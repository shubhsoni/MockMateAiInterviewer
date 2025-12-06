
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { InterviewConfig, HistoryItem } from '../types';
import { useGeminiLive } from '../hooks/useGeminiLive';
import { useMediaRecorder } from '../hooks/useMediaRecorder';
import { 
  StopCircle, Download, RefreshCw, AlertCircle, Sparkles, FileText, 
  Monitor, PictureInPicture, Pause, Play, Clock, Share
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { GoogleGenAI } from '@google/genai';

interface InterviewScreenProps {
  config: InterviewConfig;
  onBack: () => void;
}

const InterviewScreen: React.FC<InterviewScreenProps> = ({ config, onBack }) => {
  // --- Refs ---
  const cameraVideoRef = useRef<HTMLVideoElement>(null);
  const screenVideoRef = useRef<HTMLVideoElement>(null);
  const compositorRef = useRef<HTMLCanvasElement>(null);
  const outputVideoRef = useRef<HTMLVideoElement>(null); // For Browser PiP
  
  // --- State ---
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [sessionActive, setSessionActive] = useState(false);
  const [hasPermissions, setHasPermissions] = useState<boolean | null>(null);
  const [duration, setDuration] = useState(0);
  const [compositorStream, setCompositorStream] = useState<MediaStream | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isGeneratingFeedback, setIsGeneratingFeedback] = useState(false);

  // --- Hooks ---
  const { currentPrompt, isConnected, error, history, sendVideoFrame } = useGeminiLive({ 
    config, 
    isActive: sessionActive 
  });
  
  const { 
    startRecording, stopRecording, pauseRecording, resumeRecording,
    recordingBlob, isRecording, isPaused 
  } = useMediaRecorder(compositorStream);

  // --- Refs for Render Loop Access ---
  const currentPromptRef = useRef(currentPrompt);
  useEffect(() => { currentPromptRef.current = currentPrompt; }, [currentPrompt]);

  // --- Timer ---
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isRecording && !isPaused) {
      interval = setInterval(() => setDuration(d => d + 1), 1000);
    }
    return () => clearInterval(interval);
  }, [isRecording, isPaused]);

  const formatDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  // --- Initialization ---
  useEffect(() => {
    const init = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { width: 1280, height: 720, facingMode: 'user' }, 
            audio: true 
        });
        setCameraStream(stream);
        setHasPermissions(true);
      } catch (e) {
        console.error("Permissions denied", e);
        setHasPermissions(false);
      }
    };
    init();

    return () => {
      cameraStream?.getTracks().forEach(t => t.stop());
      screenStream?.getTracks().forEach(t => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Source Management ---
  useEffect(() => {
    if (cameraVideoRef.current && cameraStream) {
        cameraVideoRef.current.srcObject = cameraStream;
        // Mute the video element to prevent feedback loop (audio is handled by Web Audio API in useGeminiLive)
        cameraVideoRef.current.muted = true;
        cameraVideoRef.current.play().catch(() => {});
    }
  }, [cameraStream]);

  useEffect(() => {
    if (screenVideoRef.current && screenStream) {
        screenVideoRef.current.srcObject = screenStream;
        screenVideoRef.current.play().catch(() => {});
    }
  }, [screenStream]);

  useEffect(() => {
    if (outputVideoRef.current && compositorStream) {
        outputVideoRef.current.srcObject = compositorStream;
    }
  }, [compositorStream]);

  // --- Compositor Loop ---
  useEffect(() => {
    const canvas = compositorRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    canvas.width = 1280;
    canvas.height = 720;

    const render = () => {
        // 1. Draw Background (Screen Share or Placeholder)
        ctx.fillStyle = '#0f172a'; // Slate-900
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        if (screenVideoRef.current && screenStream && screenVideoRef.current.readyState >= 2) {
            ctx.drawImage(screenVideoRef.current, 0, 0, canvas.width, canvas.height);
        } else {
            // Placeholder
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#64748b';
            ctx.font = '600 32px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('Please Share Your Screen', canvas.width/2, canvas.height/2);
            ctx.font = '400 18px Inter, sans-serif';
            ctx.fillText('The interviewer needs to see your work environment', canvas.width/2, canvas.height/2 + 40);
        }

        // 2. Draw Prompt (Bottom Center)
        const text = currentPromptRef.current;
        if (text) {
             const padding = 24;
             const maxWidth = 800; // Constrain width
             const lineHeight = 36;
             ctx.font = '500 24px Inter, sans-serif';

             const words = text.split(' ');
             const lines = [];
             let line = words[0];
             for(let i=1; i<words.length; i++) {
                 const w = ctx.measureText(line + " " + words[i]).width;
                 if (w < maxWidth) {
                     line += " " + words[i];
                 } else { 
                     lines.push(line); 
                     line = words[i]; 
                 }
             }
             lines.push(line);

             const boxH = (lines.length * lineHeight) + (padding * 2);
             const boxW = Math.min(maxWidth + (padding * 2), canvas.width - 40); // ensure it fits screen width
             const boxX = (canvas.width - boxW) / 2;
             // Increased margin from bottom to avoid overlapping with bottom controls
             const boxY = canvas.height - boxH - 150; 

             // Box Background - White and Transparent
             ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
             ctx.beginPath();
             ctx.roundRect(boxX, boxY, boxW, boxH, 16);
             ctx.fill();
             
             // Optional shadow for white box on light background (if any)
             ctx.shadowColor = 'rgba(0, 0, 0, 0.2)';
             ctx.shadowBlur = 10;
             ctx.shadowOffsetX = 0;
             ctx.shadowOffsetY = 4;
             ctx.stroke();
             ctx.shadowColor = 'transparent'; // reset

             // Label
             ctx.fillStyle = '#3b82f6'; // Blue-500
             ctx.font = '700 12px Inter, sans-serif';
             ctx.fillText('INTERVIEWER', boxX + padding, boxY + padding + 6);

             // Text Content - Black
             ctx.fillStyle = '#1e293b'; // Slate-800
             ctx.font = '500 24px Inter, sans-serif';
             ctx.textBaseline = 'top';
             lines.forEach((l, i) => {
                 ctx.fillText(l, boxX + padding, boxY + padding + 24 + (i * lineHeight));
             });
        }
    };

    // Use setInterval instead of requestAnimationFrame to prevent freezing in background tabs
    const intervalId = setInterval(render, 40); // ~25 FPS

    // Init Stream
    if (!compositorStream) {
        const stream = canvas.captureStream(30);
        // Mix Audio from Microphone (Camera Stream)
        if (cameraStream) {
          const audioTrack = cameraStream.getAudioTracks()[0];
          if (audioTrack) stream.addTrack(audioTrack);
        }
        setCompositorStream(stream);
    }

    return () => clearInterval(intervalId);
  }, [cameraStream, screenStream, compositorStream]);

  // --- AI Vision Loop ---
  useEffect(() => {
    if (!sessionActive || !isConnected) return;
    const t = setInterval(() => {
        if (!compositorRef.current) return;
        const tmp = document.createElement('canvas');
        tmp.width = 640; tmp.height = 360;
        tmp.getContext('2d')?.drawImage(compositorRef.current, 0, 0, 640, 360);
        sendVideoFrame(tmp.toDataURL('image/jpeg', 0.6).split(',')[1]);
    }, 1000);
    return () => clearInterval(t);
  }, [sessionActive, isConnected, sendVideoFrame]);

  // --- Auto-Start Logic ---
  useEffect(() => {
      // Wait for permissions, stream ready, then start session
      if (hasPermissions && compositorStream && !sessionActive && !recordingBlob && !feedback) {
          setSessionActive(true);
      }
  }, [hasPermissions, compositorStream, sessionActive, recordingBlob, feedback]);

  // --- Recording Trigger ---
  useEffect(() => {
      if (isConnected && !isRecording && !recordingBlob) startRecording();
  }, [isConnected, isRecording, recordingBlob, startRecording]);

  // --- Actions ---
  const toggleScreenShare = async () => {
    if (screenStream) {
        screenStream.getTracks().forEach(t => t.stop());
        setScreenStream(null);
    } else {
        try {
            const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
            setScreenStream(s);
            s.getVideoTracks()[0].onended = () => setScreenStream(null);
        } catch (e) { console.log('Cancelled'); }
    }
  };

  const handleEnd = () => {
      setSessionActive(false);
      stopRecording();
      screenStream?.getTracks().forEach(t => t.stop());
      generateFeedback(history);
  };

  const generateFeedback = async (chat: HistoryItem[]) => {
      if (chat.length === 0) { setFeedback("No data."); return; }
      setIsGeneratingFeedback(true);
      try {
          const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
          const txt = chat.map(h => `${h.role}: ${h.text}`).join('\n');
          const resp = await ai.models.generateContent({
              model: 'gemini-2.5-flash',
              contents: `Review this interview transcript (${config.jobRole}):\n${txt}\n\nProvide a Markdown report:\n1. Summary\n2. Strengths\n3. Improvements`
          });
          setFeedback(resp.text || "Error generating.");
      } catch (e) { setFeedback("Failed to generate."); }
      setIsGeneratingFeedback(false);
  };

  const download = (blob: Blob | null, name: string) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click();
      document.body.removeChild(a); URL.revokeObjectURL(url);
  };

  // --- Render ---
  if (hasPermissions === false) return <div className="p-10 text-white">Permissions Denied.</div>;

  return (
    <div className="relative h-screen w-full bg-black overflow-hidden flex flex-col">
       {/* Hidden Sources */}
       <video ref={cameraVideoRef} className="hidden" muted playsInline />
       <video ref={screenVideoRef} className="hidden" muted playsInline />
       <video ref={outputVideoRef} className="invisible absolute pointer-events-none" autoPlay muted />

       {/* Main Canvas */}
       <div className="flex-1 relative flex items-center justify-center bg-slate-900">
           <canvas ref={compositorRef} className={`max-h-full max-w-full shadow-2xl ${recordingBlob ? 'opacity-20 blur' : ''}`} />
           
           {/* Top Controls Overlay */}
           {!recordingBlob && (
               <div className="absolute top-0 left-0 right-0 p-6 flex justify-between items-start pointer-events-none z-50">
                   {/* Status Badge */}
                   <div className="flex gap-4">
                       <div className="bg-black/60 backdrop-blur border border-white/10 rounded-full px-4 py-2 flex items-center gap-3">
                           <div className={`w-3 h-3 rounded-full ${isConnected ? 'bg-green-500 animate-pulse' : 'bg-yellow-500'}`} />
                           <span className="text-white text-xs font-bold tracking-wider">{isConnected ? 'LIVE' : 'CONNECTING'}</span>
                           {isRecording && !isPaused && <span className="text-red-500 text-xs font-bold border-l border-white/20 pl-2">REC</span>}
                           {isPaused && <span className="text-yellow-500 text-xs font-bold border-l border-white/20 pl-2">PAUSED</span>}
                       </div>
                       <div className="bg-black/60 backdrop-blur border border-white/10 rounded-full px-4 py-2 flex items-center gap-2 text-white font-mono">
                           <Clock className="w-4 h-4 text-blue-400" />
                           {formatDuration(duration)}
                       </div>
                   </div>

                   {/* Top Actions */}
                   <div className="flex gap-2 pointer-events-auto">
                       <div className="flex items-center gap-2 mr-2">
                            <span className="text-xs text-white/70">Enable PiP to see prompts</span>
                            <button onClick={() => outputVideoRef.current?.requestPictureInPicture().catch(()=>{})} 
                                    className="p-2 bg-black/60 hover:bg-slate-800 text-white rounded-lg border border-white/10 transition"
                                    title="PiP Mode">
                                <PictureInPicture className="w-5 h-5" />
                            </button>
                       </div>
                       
                       <button onClick={toggleScreenShare} 
                               className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition border ${screenStream ? 'bg-blue-600/20 text-blue-400 border-blue-500' : 'bg-blue-600 text-white border-blue-500 shadow-lg shadow-blue-500/50 animate-pulse'}`}>
                           {screenStream ? <Monitor className="w-4 h-4"/> : <Share className="w-4 h-4"/>}
                           {screenStream ? 'Stop Sharing' : 'Share Screen'}
                       </button>

                       {isConnected && (
                           <button onClick={handleEnd}
                                   className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-900/20">
                               <StopCircle className="w-4 h-4" /> Stop Interview
                           </button>
                       )}
                   </div>
               </div>
           )}

           {/* Bottom Bar Controls - Always visible if active */}
           {!recordingBlob && (
               <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex gap-4 pointer-events-auto z-50">
                   {isConnected && (
                        <button onClick={isPaused ? resumeRecording : pauseRecording} 
                                className="bg-slate-800/90 hover:bg-slate-700 text-white border border-white/10 backdrop-blur px-6 py-3 rounded-full font-medium flex items-center gap-2 transition shadow-lg">
                            {isPaused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
                            {isPaused ? 'Resume' : 'Pause'}
                        </button>
                   )}
                   {!isConnected && !error && (
                       <div className="text-white bg-black/60 px-6 py-2 rounded-full border border-white/10 animate-pulse">
                           Connecting to Interviewer...
                       </div>
                   )}
                   {error && (
                       <div className="text-red-300 bg-red-900/60 px-6 py-2 rounded-full border border-red-500/30 flex items-center gap-2">
                           <AlertCircle className="w-4 h-4"/> {error}
                           <button onClick={onBack} className="ml-2 underline hover:text-white">Exit</button>
                       </div>
                   )}
               </div>
           )}
       </div>

       {/* Post-Session Modal */}
       {recordingBlob && (
           <div className="absolute inset-0 z-[60] bg-slate-900/90 backdrop-blur-xl flex items-center justify-center p-8">
               <div className="bg-slate-800 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-4xl h-[80vh] flex overflow-hidden">
                   {/* Left: Actions */}
                   <div className="w-1/3 bg-slate-900/50 p-8 border-r border-slate-700 flex flex-col">
                       <h2 className="text-2xl font-bold text-white mb-2">Interview Ended</h2>
                       <p className="text-slate-400 text-sm mb-8">Great job! Save your session below.</p>
                       <button onClick={() => download(recordingBlob, 'interview.webm')} className="btn-primary mb-3 py-3 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl transition">
                           <Download className="w-4 h-4" /> Save Video
                       </button>
                       <button onClick={() => {
                           const txt = history.map(h => `${h.role}: ${h.text}`).join('\n\n');
                           download(new Blob([txt]), 'transcript.txt');
                       }} className="mb-auto py-3 flex items-center justify-center gap-2 bg-slate-700 hover:bg-slate-600 text-white rounded-xl transition">
                           <FileText className="w-4 h-4" /> Save Transcript
                       </button>
                       <button onClick={onBack} className="py-3 flex items-center justify-center gap-2 border border-slate-600 text-slate-300 hover:bg-slate-800 rounded-xl transition">
                           <RefreshCw className="w-4 h-4" /> New Session
                       </button>
                   </div>
                   {/* Right: Feedback */}
                   <div className="w-2/3 p-8 overflow-y-auto bg-slate-900">
                       <div className="flex items-center gap-2 text-blue-400 mb-6 font-bold uppercase tracking-wider text-sm">
                           <Sparkles className="w-4 h-4" /> AI Analysis
                       </div>
                       {isGeneratingFeedback ? (
                           <div className="space-y-4 animate-pulse">
                               <div className="h-4 bg-slate-800 rounded w-3/4"></div>
                               <div className="h-4 bg-slate-800 rounded w-1/2"></div>
                               <div className="h-32 bg-slate-800 rounded w-full"></div>
                           </div>
                       ) : (
                           <div className="markdown-body text-slate-300 text-sm leading-relaxed">
                               <ReactMarkdown>{feedback || ''}</ReactMarkdown>
                           </div>
                       )}
                   </div>
               </div>
           </div>
       )}
    </div>
  );
};

export default InterviewScreen;
