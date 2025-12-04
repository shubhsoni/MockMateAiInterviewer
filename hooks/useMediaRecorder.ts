import { useState, useRef, useEffect, useCallback } from 'react';

export const useMediaRecorder = (stream: MediaStream | null) => {
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [recordingBlob, setRecordingBlob] = useState<Blob | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (stream && !mediaRecorderRef.current) {
      try {
        const recorder = new MediaRecorder(stream, {
           mimeType: 'video/webm;codecs=vp9' 
        });
        
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) {
            chunksRef.current.push(e.data);
          }
        };

        recorder.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: 'video/webm' });
          setRecordingBlob(blob);
          chunksRef.current = [];
          setIsPaused(false);
        };

        mediaRecorderRef.current = recorder;
      } catch (e) {
        console.error("MediaRecorder initialization failed", e);
      }
    }
  }, [stream]);

  const startRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'inactive') {
      mediaRecorderRef.current.start();
      setIsRecording(true);
      setIsPaused(false);
      setRecordingBlob(null); // Reset previous recording
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      setIsPaused(false);
    }
  }, []);

  const pauseRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.pause();
      setIsPaused(true);
    }
  }, []);

  const resumeRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
      mediaRecorderRef.current.resume();
      setIsPaused(false);
    }
  }, []);

  return { 
    startRecording, 
    stopRecording, 
    pauseRecording, 
    resumeRecording, 
    isRecording, 
    isPaused, 
    recordingBlob 
  };
};