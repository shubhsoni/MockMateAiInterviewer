
import React, { useEffect, useRef, useState } from 'react';
import { InterviewConfig, HistoryItem } from '../types';
import { useGeminiLive } from '../hooks/useGeminiLive';
import { useMediaRecorder } from '../hooks/useMediaRecorder';
import { 
  StopCircle, Download, RefreshCw, AlertCircle, Radio, Sparkles, FileText, 
  Monitor, Camera, X, PictureInPicture, Info, Video as VideoIcon, VideoOff, Pause, Play, Clock
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { GoogleGenAI } from '@google/genai';

interface InterviewScreenProps {
  config: InterviewConfig;
  onBack: () => void;
}

type VisualMode = 'camera' | 'screen';

const InterviewScreen: React.FC<InterviewScreenProps> = ({ config, onBack }) => {
  // Refs for visual elements
  const cameraVideoRef = useRef<HTMLVideoElement>(null); // Hidden source for camera
  const screenVideoRef = useRef<HTMLVideoElement>(null); // Hidden source for screen share
  const compositorRef = useRef<HTMLCanvasElement>(null); // Main output canvas (visible + recording source)
  const outputVideoRef = useRef<HTMLVideoElement>(null); // Hidden video for PiP playback
  
  // State
  const [visualMode, setVisualMode] = useState<VisualMode>('camera');
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [sessionActive, setSessionActive] = useState(false);
  const [hasPermissions, setHasPermissions] = useState<boolean | null>(null);
  const [isCameraEnabled, setIsCameraEnabled] = useState(true);

  // Timer State
  const [duration, setDuration] = useState(0);

  // Recording State (Stream from Compositor)
  const [compositorStream, setCompositorStream] = useState<MediaStream | null>(null);

  // Feedback State
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isGeneratingFeedback, setIsGeneratingFeedback] = useState(false);

  // Gemini Live Hook
  const { currentPrompt, isConnected, error, history, sendVideoFrame } = useGeminiLive({ 
    config, 
    isActive: sessionActive 
  });
  
  // Ref for prompt to access inside render loop
  const currentPromptRef = useRef(currentPrompt);
  useEffect(() => {
    currentPromptRef.current = currentPrompt;
  }, [currentPrompt]);

  // Media Recorder Hook - Uses the COMPOSITOR stream now
  const { 
    startRecording, 
    stopRecording, 
    pauseRecording,
    resumeRecording,
    recordingBlob, 
    isRecording, 
    isPaused 
  } = useMediaRecorder(compositorStream);

  // Timer Logic
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isRecording && !isPaused) {
      interval = setInterval(() => {
        setDuration(prev => prev + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isRecording, isPaused]);

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Initialize Camera
  useEffect(() => {
    const initCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { width: 1280, height: 720, facingMode: 'user' }, 
            audio: true 
        });
        setCameraStream(stream);
        setHasPermissions(true);
      } catch (e) {
        console.error("Camera access denied", e);
        setHasPermissions(false);
      }
    };
    initCamera();

    return () => {
      if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
      }
      if (screenStream) {
        screenStream.getTracks().forEach(track => track.stop());
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update hidden Video Sources based on streams
  useEffect(() => {
    if (cameraVideoRef.current && cameraStream) {
        cameraVideoRef.current.srcObject = cameraStream;
        // Explicitly play to ensure video starts
        cameraVideoRef.current.play().catch(e => console.error("Error playing camera video", e));
    }
  }, [cameraStream]);

  useEffect(() => {
    if (screenVideoRef.current && screenStream) {
        screenVideoRef.current.srcObject = screenStream;
        screenVideoRef.current.play().catch(e => console.error("Error playing screen video", e));
    }
  }, [screenStream]);

  // Start logic: Only start recording when connection is established
  useEffect(() => {
    if (isConnected && !isRecording && !recordingBlob) {
        startRecording();
    }
  }, [isConnected, isRecording, recordingBlob, startRecording]);

  // COMPOSITOR LOOP: Merges Camera/Screen into one canvas
  useEffect(() => {
    const canvas = compositorRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    // Initialize dimensions
    canvas.width = 1280;
    canvas.height = 720;

    let animationFrameId: number;

    const renderLoop = () => {
        // Clear background
        ctx.fillStyle = '#0f172a'; // Slate-900
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        if (visualMode === 'screen') {
            // Draw Screen Share as background
            if (screenVideoRef.current && screenVideoRef.current.readyState >= 2) {
                ctx.drawImage(screenVideoRef.current, 0, 0, canvas.width, canvas.height);
            }
            
            // Draw PIP (Picture-in-Picture) Camera
            const pipWidth = 320; // 1/4 of width
            const pipHeight = 180;
            const padding = 24;
            const x = canvas.width - pipWidth - padding;
            const y = padding; // Top padding

            ctx.save();
            ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
            ctx.shadowBlur = 20;

            if (isCameraEnabled && cameraVideoRef.current && cameraVideoRef.current.readyState >= 2) {
                ctx.drawImage(cameraVideoRef.current, x, y, pipWidth, pipHeight);
            } else {
                // Draw Placeholder for PIP
                ctx.fillStyle = '#1e293b'; // Slate-800
                ctx.fillRect(x, y, pipWidth, pipHeight);
                ctx.fillStyle = '#64748b'; // Slate-500
                ctx.font = '500 16px Inter, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('Camera Off', x + pipWidth/2, y + pipHeight/2);
            }
            
            // Draw Border
            ctx.shadowBlur = 0; 
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
            ctx.lineWidth = 2;
            ctx.strokeRect(x, y, pipWidth, pipHeight);
            ctx.restore();

        } else {
            // Camera Mode (Full Screen)
            if (isCameraEnabled && cameraVideoRef.current && cameraVideoRef.current.readyState >= 2) {
                ctx.drawImage(cameraVideoRef.current, 0, 0, canvas.width, canvas.height);
            } else {
                // Draw Placeholder for Full Screen
                ctx.fillStyle = '#0f172a';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                
                ctx.fillStyle = '#334155';
                ctx.beginPath();
                ctx.arc(canvas.width/2, canvas.height/2, 80, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = '#94a3b8';
                ctx.font = '600 24px Inter, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('Camera Paused', canvas.width/2, canvas.height/2);
            }
        }

        // --- Draw Prompt Overlay on Canvas ---
        const promptText = currentPromptRef.current;
        if (promptText) {
            const padding = 24;
            const bottomMargin = 180; // Increased to 180 to avoid overlap with bottom controls
            const maxWidth = canvas.width * 0.8; // 80% width
            
            ctx.save();
            ctx.font = '500 28px Inter, system-ui, sans-serif';
            
            // Word Wrap Logic
            const words = promptText.split(' ');
            const lines = [];
            let currentLine = words[0];

            for (let i = 1; i < words.length; i++) {
                const width = ctx.measureText(currentLine + " " + words[i]).width;
                if (width < maxWidth) {
                    currentLine += " " + words[i];
                } else {
                    lines.push(currentLine);
                    currentLine = words[i];
                }
            }
            lines.push(currentLine);

            const lineHeight = 40;
            const boxHeight = (lines.length * lineHeight) + (padding * 2);
            const boxWidth = maxWidth + (padding * 2);
            const boxX = (canvas.width - boxWidth) / 2;
            const boxY = canvas.height - boxHeight - bottomMargin;

            // Draw Box Background
            ctx.fillStyle = 'rgba(15, 23, 42, 0.9)'; // Darker Slate for better readability
            ctx.beginPath();
            if (typeof ctx.roundRect === 'function') {
                ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 16);
            } else {
                ctx.rect(boxX, boxY, boxWidth, boxHeight);
            }
            ctx.fill();
            
            // Draw Border
            ctx.strokeStyle = 'rgba(96, 165, 250, 0.3)'; // Blue tint border
            ctx.lineWidth = 2;
            ctx.stroke();

            // Draw "Interviewer" Label
            ctx.font = '700 14px Inter, system-ui, sans-serif';
            ctx.fillStyle = '#60a5fa'; // Blue-400
            ctx.textAlign = 'left';
            ctx.fillText('INTERVIEWER', boxX + padding, boxY + padding + 5);

            // Draw Text
            ctx.font = '500 28px Inter, system-ui, sans-serif';
            ctx.fillStyle = '#ffffff';
            ctx.textBaseline = 'top';
            
            lines.forEach((line, i) => {
                ctx.fillText(line, boxX + padding, boxY + padding + 20 + (i * lineHeight));
            });

            ctx.restore();
        }

        animationFrameId = requestAnimationFrame(renderLoop);
    };

    renderLoop();

    // Capture stream from this canvas for recording
    if (!compositorStream) {
        const stream = canvas.captureStream(30);
        // Add audio track from camera stream
        if (cameraStream) {
            const audioTracks = cameraStream.getAudioTracks();
            if (audioTracks.length > 0) {
                stream.addTrack(audioTracks[0]);
            }
        }
        setCompositorStream(stream);
    }

    return () => {
        cancelAnimationFrame(animationFrameId);
    };
  }, [visualMode, cameraStream, screenStream, compositorStream, isCameraEnabled]);

  // AI VISION LOOP: Send frames to Gemini
  useEffect(() => {
    if (!sessionActive || !isConnected || !isCameraEnabled) return;

    const interval = setInterval(() => {
        if (compositorRef.current) {
            // Downscale for AI
            const offscreen = document.createElement('canvas');
            offscreen.width = 640;
            offscreen.height = 360;
            const ctx = offscreen.getContext('2d');
            ctx?.drawImage(compositorRef.current, 0, 0, 640, 360);
            
            const base64 = offscreen.toDataURL('image/jpeg', 0.8).split(',')[1];
            sendVideoFrame(base64);
        }
    }, 1000); // 1 FPS

    return () => clearInterval(interval);
  }, [sessionActive, isConnected, sendVideoFrame, isCameraEnabled]);

  // Handle PiP Output Video
  useEffect(() => {
     if (outputVideoRef.current && compositorStream) {
         outputVideoRef.current.srcObject = compositorStream;
         outputVideoRef.current.play().catch(e => console.error("PiP Video Play Error", e));
     }
  }, [compositorStream]);

  // Auto-start session request when ready
  useEffect(() => {
    if (hasPermissions && !sessionActive && !recordingBlob && !feedback && compositorStream) {
      setSessionActive(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPermissions, compositorStream]);

  // Screen Share Handler
  const toggleScreenShare = async () => {
    if (visualMode === 'screen') {
        // Stop sharing
        if (screenStream) {
            screenStream.getTracks().forEach(t => t.stop());
            setScreenStream(null);
        }
        setVisualMode('camera');
    } else {
        try {
            const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
            setScreenStream(stream);
            setVisualMode('screen');
            
            stream.getVideoTracks()[0].onended = () => {
                setScreenStream(null);
                setVisualMode('camera');
            };
        } catch (e) {
            console.error("Screen share cancelled", e);
        }
    }
  };

  const togglePiP = async () => {
      if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
      } else if (outputVideoRef.current) {
          try {
              await outputVideoRef.current.requestPictureInPicture();
          } catch(e) { console.error("PiP failed", e); }
      }
  };

  const toggleCamera = () => {
      if (cameraStream) {
          const videoTrack = cameraStream.getVideoTracks()[0];
          if (videoTrack) {
              videoTrack.enabled = !videoTrack.enabled;
              setIsCameraEnabled(videoTrack.enabled);
          }
      }
  };

  const handleEndSession = () => {
    setSessionActive(false);
    stopRecording();
    if (screenStream) {
        screenStream.getTracks().forEach(t => t.stop());
    }
    setTimeout(() => {
        generateFeedback(history);
    }, 1000);
  };

  const generateFeedback = async (chatHistory: HistoryItem[]) => {
      if (chatHistory.length === 0) {
          setFeedback("No interview transcript available to analyze.");
          return;
      }
      setIsGeneratingFeedback(true);
      
      try {
          const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
          const transcript = chatHistory.map(h => `${h.role === 'user' ? 'Candidate' : 'Interviewer'}: ${h.text}`).join('\n');
          
          const prompt = `
          You are an expert Interview Coach. 
          Analyze the following mock interview transcript for the role of ${config.jobRole}.
          
          TRANSCRIPT:
          ${transcript}
          
          Provide a CONCISE feedback report in Markdown (max 400 words).
          ONLY generate this report if there is sufficient information in the transcript to evaluate the candidate. 
          If the transcript is empty or too short (e.g., just greetings), reply with "Insufficient data for feedback."

          Structure if data is sufficient:
          1. **Executive Summary**: 2-3 sentences on overall performance.
          2. **Key Strengths**: Bullet points of what went well.
          3. **Critical Improvements**: Bullet points of main areas to fix.
          `;

          const response = await ai.models.generateContent({
              model: 'gemini-2.5-flash',
              contents: prompt
          });
          
          setFeedback(response.text || "Could not generate feedback.");
      } catch (e) {
          console.error("Feedback generation failed", e);
          setFeedback("Failed to generate AI feedback. Please try again.");
      } finally {
          setIsGeneratingFeedback(false);
      }
  };

  const downloadRecording = () => {
    if (recordingBlob) {
      const url = URL.createObjectURL(recordingBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `interview-session-${new Date().toISOString()}.webm`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };

  const downloadTranscript = () => {
    if (history.length === 0) return;
    const text = history.map(h => `${h.role === 'user' ? 'Candidate' : 'Interviewer'}: ${h.text}`).join('\n\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `interview-transcript-${new Date().toISOString()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (hasPermissions === false) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white">
        <div className="text-center p-8 bg-red-900/20 border border-red-500/50 rounded-xl">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">Permissions Denied</h2>
          <p className="text-slate-300">Please allow camera and microphone access to continue.</p>
          <button onClick={onBack} className="mt-6 px-4 py-2 bg-slate-700 rounded-lg hover:bg-slate-600 transition">Go Back</button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-screen w-full bg-slate-950 overflow-hidden flex flex-col">
      
      {/* Hidden Source Elements */}
      <video ref={cameraVideoRef} autoPlay muted playsInline className="hidden" onLoadedMetadata={(e) => e.currentTarget.play()} />
      <video ref={screenVideoRef} autoPlay muted playsInline className="hidden" onLoadedMetadata={(e) => e.currentTarget.play()} />
      <video ref={outputVideoRef} autoPlay muted className="invisible absolute w-1 h-1 pointer-events-none" />
      
      {/* Main Display Canvas */}
      <div className="absolute inset-0 flex items-center justify-center bg-black">
          <canvas 
            ref={compositorRef} 
            className={`w-full h-full object-contain ${recordingBlob ? 'opacity-20 blur-md' : 'opacity-100'}`}
          />
      </div>

      {/* Top Bar: Connection & Timer */}
      {!recordingBlob && (
        <div className="absolute top-6 left-6 right-6 z-20 flex justify-between items-start pointer-events-none">
          <div className="flex items-center space-x-3 bg-black/40 backdrop-blur-md px-4 py-2 rounded-full border border-white/10 pointer-events-auto">
            <div className={`w-3 h-3 rounded-full ${isConnected ? 'bg-green-500 animate-pulse' : 'bg-yellow-500'}`}></div>
            <span className="text-white text-xs font-medium uppercase tracking-wider">
              {isConnected ? 'Live' : 'Connecting...'}
            </span>
            {isRecording && !isPaused && (
                <div className="flex items-center space-x-2 pl-2 border-l border-white/20">
                    <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse"></div>
                    <span className="text-white text-xs">REC</span>
                </div>
            )}
             {isPaused && (
                <div className="flex items-center space-x-2 pl-2 border-l border-white/20">
                    <div className="w-2 h-2 bg-yellow-500 rounded-full"></div>
                    <span className="text-white text-xs">PAUSED</span>
                </div>
            )}
          </div>
          
          <div className="bg-black/40 backdrop-blur-md px-4 py-2 rounded-full border border-white/10 pointer-events-auto flex items-center gap-2">
             <Clock className="w-4 h-4 text-blue-400" />
             <span className="text-white font-mono font-medium">{formatDuration(duration)}</span>
          </div>

          <div className="flex flex-col items-end gap-2 pointer-events-auto">
              <div className="flex gap-2">
                <button onClick={togglePiP} title="Pop out Video" className="flex items-center justify-center p-2 rounded-lg bg-black/40 text-slate-300 border border-white/10 hover:bg-slate-800 transition backdrop-blur-md">
                    <PictureInPicture className="w-4 h-4" />
                </button>
                
                <button onClick={toggleCamera} className={`flex items-center justify-center p-2 rounded-lg border border-white/10 transition backdrop-blur-md ${!isCameraEnabled ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30' : 'bg-black/40 text-slate-300 hover:bg-slate-800'}`}>
                    {isCameraEnabled ? <VideoIcon className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                </button>

                <button 
                    onClick={() => setVisualMode('camera')}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition backdrop-blur-md border ${visualMode === 'camera' ? 'bg-blue-600 text-white border-blue-500 shadow-lg shadow-blue-500/20' : 'bg-black/40 text-slate-300 border-white/10 hover:bg-slate-800'}`}
                >
                    <Camera className="w-4 h-4" /> Camera
                </button>
                <button 
                    onClick={toggleScreenShare}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition backdrop-blur-md border ${visualMode === 'screen' ? 'bg-blue-600 text-white border-blue-500 shadow-lg shadow-blue-500/20' : 'bg-black/40 text-slate-300 border-white/10 hover:bg-slate-800'}`}
                >
                    {visualMode === 'screen' ? <X className="w-4 h-4" /> : <Monitor className="w-4 h-4" />} 
                    {visualMode === 'screen' ? 'Stop Share' : 'Share Screen'}
                </button>
              </div>
          </div>
        </div>
      )}

      {/* Error Toast */}
      {error && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 bg-red-600 text-white px-6 py-3 rounded-lg shadow-xl z-50">
          {error}
        </div>
      )}

      {/* Main Interaction Area */}
      <div className="relative z-10 flex-1 flex flex-col justify-end pb-12 px-4 md:px-12 lg:px-24 pointer-events-none">
        
        {/* Post Interview Screen - Same as before */}
        {recordingBlob ? (
          <div className="absolute inset-0 flex items-center justify-center z-30 overflow-y-auto p-4 md:p-8 pointer-events-auto">
             <div className="bg-slate-900/95 backdrop-blur-xl border border-slate-700 rounded-2xl w-full max-w-4xl shadow-2xl flex flex-col md:flex-row overflow-hidden max-h-full">
                <div className="w-full md:w-1/3 bg-slate-800/50 p-6 md:p-8 border-r border-slate-700 flex flex-col justify-center">
                    <h2 className="text-2xl font-bold text-white mb-2">Interview Complete</h2>
                    <p className="text-slate-400 mb-8 text-sm">Download your recording and review the AI feedback.</p>
                    <div className="space-y-3">
                        <button onClick={downloadRecording} className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-medium py-3 rounded-xl transition shadow-lg shadow-blue-900/20">
                            <Download className="w-4 h-4" /> Save Video
                        </button>
                         <button onClick={downloadTranscript} className="w-full flex items-center justify-center gap-2 bg-slate-700 hover:bg-slate-600 text-white font-medium py-3 rounded-xl transition">
                            <FileText className="w-4 h-4" /> Save Transcript
                        </button>
                        <button onClick={onBack} className="w-full flex items-center justify-center gap-2 border border-slate-600 hover:bg-slate-700 text-slate-300 font-medium py-3 rounded-xl transition mt-4">
                            <RefreshCw className="w-4 h-4" /> Start New
                        </button>
                    </div>
                </div>
                <div className="w-full md:w-2/3 p-6 md:p-8 bg-slate-900 overflow-y-auto custom-scrollbar">
                    <div className="flex items-center gap-2 mb-6 text-blue-400">
                        <Sparkles className="w-5 h-5" />
                        <h3 className="font-bold text-lg uppercase tracking-wide">AI Feedback Report</h3>
                    </div>
                    {isGeneratingFeedback ? (
                        <div className="flex flex-col items-center justify-center py-12 space-y-4">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
                            <p className="text-slate-400 text-sm animate-pulse">Analyzing visual & verbal responses...</p>
                        </div>
                    ) : feedback ? (
                        <div className="markdown-body text-slate-300 text-sm">
                            <ReactMarkdown>{feedback}</ReactMarkdown>
                        </div>
                    ) : (
                        <div className="text-center py-12 text-slate-500">
                           <FileText className="w-12 h-12 mx-auto mb-2 opacity-50" />
                           <p>No feedback generated.</p>
                           <button onClick={() => generateFeedback(history)} className="text-blue-400 text-sm mt-2 hover:underline">Try Again</button>
                        </div>
                    )}
                </div>
             </div>
          </div>
        ) : (
          /* Live Prompt Control Bar */
          <div className="w-full max-w-4xl mx-auto mb-8 transition-all duration-500 ease-in-out">
            {!isConnected && !error && (
                <div className="flex justify-center items-center h-32">
                    <div className="flex items-center gap-3 bg-black/60 px-6 py-3 rounded-full backdrop-blur">
                        <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce"></div>
                        <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce delay-100"></div>
                        <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce delay-200"></div>
                        <span className="text-slate-300 text-sm font-medium ml-2">Connecting to AI Interviewer...</span>
                    </div>
                </div>
            )}
            
            {isConnected && (
                <div className="flex justify-center items-center gap-4 pointer-events-auto">
                    {/* Pause/Resume Recording */}
                    {isRecording && !isPaused ? (
                        <button
                            onClick={pauseRecording}
                            className="flex items-center gap-2 bg-yellow-500/20 hover:bg-yellow-500/30 text-yellow-500 border border-yellow-500/50 backdrop-blur-sm px-6 py-4 rounded-full transition-all font-bold shadow-lg"
                        >
                            <Pause className="w-5 h-5 fill-current" />
                            Pause
                        </button>
                    ) : (
                        <button
                            onClick={resumeRecording}
                            disabled={!isRecording && !isPaused} // Only enable if paused, logic could be adjusted if we want manual start from scratch
                            className={`flex items-center gap-2 backdrop-blur-sm px-6 py-4 rounded-full transition-all font-bold shadow-lg ${!isRecording && !isPaused ? 'hidden' : 'bg-green-500/20 hover:bg-green-500/30 text-green-500 border border-green-500/50'}`}
                        >
                            <Play className="w-5 h-5 fill-current" />
                            Resume
                        </button>
                    )}

                    <button
                        onClick={handleEndSession}
                        className="group flex items-center gap-2 bg-red-500/20 hover:bg-red-500 hover:text-white text-red-500 border border-red-500/50 backdrop-blur-sm px-8 py-4 rounded-full transition-all duration-300 font-bold shadow-lg"
                    >
                        <StopCircle className="w-5 h-5 group-hover:scale-110 transition-transform" />
                        End Interview
                    </button>
                </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default InterviewScreen;
