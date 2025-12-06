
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
  
  // Refs for cleanup and stable access
  const sessionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const isMountedRef = useRef(true);
  
  // Accumulate turns
  const currentModelRef = useRef<string>('');
  const currentUserRef = useRef<string>('');

  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);

  const cleanup = useCallback(() => {
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (sessionRef.current) {
      // close() is async in some SDK versions, or synchronous in others. 
      // Wrap in try/catch for safety.
      try { sessionRef.current.close(); } catch(e) {}
      sessionRef.current = null;
    }
    if (isMountedRef.current) {
      setIsConnected(false);
    }
  }, []);

  const sendVideoFrame = useCallback((base64Data: string) => {
    if (sessionRef.current) {
      try {
        sessionRef.current.sendRealtimeInput({ 
          media: { 
            mimeType: 'image/jpeg', 
            data: base64Data 
          } 
        });
      } catch (e) {
        console.warn("Failed to send frame", e);
      }
    }
  }, []);

  useEffect(() => {
    if (!isActive) {
      cleanup();
      return;
    }

    const initSession = async () => {
      try {
        if (!process.env.API_KEY) throw new Error('API Key missing');

        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        
        // 1. Setup Audio Input
        const stream = await navigator.mediaDevices.getUserMedia({ audio: {
            channelCount: 1,
            sampleRate: 16000,
        }});
        streamRef.current = stream;
        
        const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
          sampleRate: 16000,
        });
        audioContextRef.current = audioContext;

        const source = audioContext.createMediaStreamSource(stream);
        const processor = audioContext.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        
        // Silence node to keep graph active without feedback
        const silence = audioContext.createGain();
        silence.gain.value = 0;
        
        source.connect(processor);
        processor.connect(silence);
        silence.connect(audioContext.destination);

        // 2. Prepare System Instructions
        const customQ = config.customQuestions?.length 
          ? `Specific questions to ask:\n${config.customQuestions.map((q,i) => `${i+1}. ${q}`).join('\n')}` 
          : '';

        const systemInstruction = `
          You are an expert technical interviewer for the role: ${config.jobRole}.
          Context: ${config.jobDescription}.
          ${customQ}
          
          Guidelines:
          - ALWAYS speak and respond in ENGLISH only. Even if the user speaks another language, reply in English.
          - Ask ONE concise question at a time.
          - Focus on system design, technical depth, and problem solving.
          - Watch the video input for diagrams or code. Comment on them.
          - If the user shares a screen, treat it as a whiteboard session.
          - Be professional but encouraging.
        `;

        // 3. Connect to Gemini Live
        const session = await ai.live.connect({
          model: 'gemini-2.5-flash-native-audio-preview-09-2025',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
            systemInstruction: { parts: [{ text: systemInstruction }] },
            outputAudioTranscription: {}, 
            inputAudioTranscription: {},
          },
          callbacks: {
            onopen: () => {
              if (isMountedRef.current) {
                console.log('Session connected');
                setIsConnected(true);
                setHistory([]);
              }
            },
            onmessage: (msg: LiveServerMessage) => {
              if (!isMountedRef.current) return;

              const { serverContent } = msg;
              if (!serverContent) return;

              if (serverContent.outputTranscription?.text) {
                currentModelRef.current += serverContent.outputTranscription.text;
                setCurrentPrompt(currentModelRef.current);
              }
              
              if (serverContent.inputTranscription?.text) {
                currentUserRef.current += serverContent.inputTranscription.text;
              }

              if (serverContent.turnComplete) {
                if (currentUserRef.current.trim()) {
                   setHistory(h => [...h, { role: 'user', text: currentUserRef.current }]);
                }
                if (currentModelRef.current.trim()) {
                   setHistory(h => [...h, { role: 'model', text: currentModelRef.current }]);
                }
                currentUserRef.current = '';
                currentModelRef.current = '';
              }
            },
            onclose: () => {
               if (isMountedRef.current) setIsConnected(false);
            },
            onerror: (e) => {
               console.error('Session error', e);
               if (isMountedRef.current) {
                 setError("Connection interrupted");
                 setIsConnected(false);
               }
            }
          }
        });

        sessionRef.current = session;

        // 4. Start Audio Streaming
        processor.onaudioprocess = (e) => {
          if (!sessionRef.current) return;
          const inputData = e.inputBuffer.getChannelData(0);
          sessionRef.current.sendRealtimeInput({ media: createPcmBlob(inputData) });
        };

      } catch (err: any) {
        if (isMountedRef.current) {
          console.error("Setup failed", err);
          setError(err.message || "Failed to connect");
          setIsConnected(false);
        }
      }
    };

    initSession();

    return () => cleanup();
  }, [isActive, config, cleanup]);

  return { currentPrompt, isConnected, error, history, sendVideoFrame };
};
