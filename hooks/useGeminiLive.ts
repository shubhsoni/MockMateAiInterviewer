
import { useState, useRef, useEffect, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { InterviewConfig, HistoryItem } from '../types';
import { createPcmBlob } from '../utils/audioUtils';

interface UseGeminiLiveProps {
  config: InterviewConfig;
  isActive: boolean;
}

export const useGeminiLive = ({ config, isActive }: UseGeminiLiveProps) => {
  const [currentPrompt, setCurrentPrompt] = useState<string>('');
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  
  // Use refs for mutable state to avoid closure staleness in callbacks
  const sessionPromiseRef = useRef<Promise<any> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  
  // Track current turns to build history
  const currentModelRef = useRef<string>('');
  const currentUserRef = useRef<string>('');

  const cleanup = useCallback(() => {
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (sourceRef.current) {
      sourceRef.current.disconnect();
      sourceRef.current = null;
    }
    if (gainNodeRef.current) {
      gainNodeRef.current.disconnect();
      gainNodeRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    if (sessionPromiseRef.current) {
      sessionPromiseRef.current.then(session => {
        try {
            session.close(); 
        } catch(e) {
            console.warn("Session already closed");
        }
      });
      sessionPromiseRef.current = null;
    }
    setIsConnected(false);
  }, []);

  const sendVideoFrame = useCallback((base64Data: string) => {
    if (sessionPromiseRef.current) {
      sessionPromiseRef.current.then(session => {
        try {
          session.sendRealtimeInput({ 
            media: { 
              mimeType: 'image/jpeg', 
              data: base64Data 
            } 
          });
        } catch (e) {
          console.error("Error sending video frame", e);
        }
      });
    }
  }, []);

  useEffect(() => {
    if (!isActive) {
      cleanup();
      return;
    }

    const startSession = async () => {
      try {
        if (!process.env.API_KEY) {
          throw new Error('API Key not found');
        }

        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        
        // Setup Audio Input (16kHz for Gemini)
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        
        const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
          sampleRate: 16000,
        });
        audioContextRef.current = audioContext;

        const source = audioContext.createMediaStreamSource(stream);
        sourceRef.current = source;

        // Use ScriptProcessor for raw PCM access
        const processor = audioContext.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        
        // Create a gain node with 0 gain to prevent feedback loop (hearing yourself)
        // while still keeping the audio graph active for the ScriptProcessor
        const silence = audioContext.createGain();
        silence.gain.value = 0;
        gainNodeRef.current = silence;

        let customQuestionsInstruction = '';
        if (config.customQuestions && config.customQuestions.length > 0) {
          customQuestionsInstruction = `
          The user has specified a list of required probing questions for this interview template. 
          You must weave these questions into the conversation naturally, ideally one every 1-2 turns, or when relevant to the candidate's previous answer.
          
          Required Questions:
          ${config.customQuestions.map((q, i) => `${i+1}. ${q}`).join('\n')}
          `;
        }

        const systemInstructionText = `
          You are an expert technical interviewer conducting a video mock interview.
          The candidate is applying for the role of: ${config.jobRole}.
          Job Description context: ${config.jobDescription}.
          ${customQuestionsInstruction}
          
          Your Goal:
          1. Ask probing questions to assess both depth (technical details) and breadth (system design, soft skills).
          2. Listen to the candidate's audio response carefully.
          3. WATCH the video input. The candidate may share their screen to show code, diagrams, or other documents.
          4. If they share their screen, explicitly COMMENT on what you see.
          5. Use the visual information to assess their technical communication skills.
          6. If their answer is shallow, follow up with a specific "Why" or "How" question.
          7. Keep your questions concise (1-2 sentences max).
          8. BE PATIENT. Wait for them to finish speaking before asking the next question.
          
          IMPORTANT: You must output AUDIO. I will be muting it and showing your text transcription to the user.
        `;

        // Connect to Gemini Live
        const sessionPromise = ai.live.connect({
          model: 'gemini-2.5-flash-native-audio-preview-09-2025',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } }
            },
            // Properly format systemInstruction as a Content part to avoid protocol errors
            systemInstruction: { parts: [{ text: systemInstructionText }] },
            outputAudioTranscription: {}, 
            inputAudioTranscription: {},
          },
          callbacks: {
            onopen: () => {
              console.log('Gemini Live Session Opened');
              setIsConnected(true);
              setHistory([]);
              
              // Connect audio pipeline: Source -> Processor -> Silence -> Destination
              source.connect(processor);
              processor.connect(silence);
              silence.connect(audioContext.destination);
              
              processor.onaudioprocess = (e) => {
                const inputData = e.inputBuffer.getChannelData(0);
                const pcmBlob = createPcmBlob(inputData);
                
                // Send audio chunk
                if (sessionPromiseRef.current) {
                  sessionPromiseRef.current.then(session => {
                    session.sendRealtimeInput({ media: pcmBlob });
                  });
                }
              };
            },
            onmessage: async (message: LiveServerMessage) => {
              // Handle Output Transcription (Model)
              if (message.serverContent?.outputTranscription) {
                const text = message.serverContent.outputTranscription.text;
                currentModelRef.current += text;
                setCurrentPrompt(currentModelRef.current);
              }

              // Handle Input Transcription (User)
              if (message.serverContent?.inputTranscription) {
                const text = message.serverContent.inputTranscription.text;
                currentUserRef.current += text;
              }

              // Handle Turn Complete
              if (message.serverContent?.turnComplete) {
                if (currentUserRef.current.trim()) {
                  setHistory(prev => [...prev, { role: 'user', text: currentUserRef.current }]);
                }
                if (currentModelRef.current.trim()) {
                  setHistory(prev => [...prev, { role: 'model', text: currentModelRef.current }]);
                }
                
                // Clear buffers
                currentModelRef.current = '';
                currentUserRef.current = '';
              }
            },
            onclose: () => {
              console.log('Gemini Live Session Closed');
              setIsConnected(false);
            },
            onerror: (e) => {
              console.error('Gemini Live Error', e);
              const msg = (e as any).message || "Connection error occurred.";
              setError(msg);
              setIsConnected(false);
            }
          }
        });

        sessionPromiseRef.current = sessionPromise;

      } catch (err: any) {
        console.error("Failed to start session", err);
        setError(err.message || "Failed to start interview session");
        setIsConnected(false);
      }
    };

    startSession();

    return () => {
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  return { currentPrompt, isConnected, error, history, sendVideoFrame };
};
