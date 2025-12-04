import React, { useState } from 'react';
import SetupScreen from './components/SetupScreen';
import InterviewScreen from './components/InterviewScreen';
import { AppState, InterviewConfig } from './types';

const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState>(AppState.SETUP);
  const [config, setConfig] = useState<InterviewConfig | null>(null);

  const handleStartInterview = (newConfig: InterviewConfig) => {
    setConfig(newConfig);
    setAppState(AppState.INTERVIEW);
  };

  const handleBackToSetup = () => {
    setAppState(AppState.SETUP);
    setConfig(null);
  };

  return (
    <div className="antialiased text-slate-900">
      {appState === AppState.SETUP && (
        <SetupScreen onStart={handleStartInterview} />
      )}
      
      {appState === AppState.INTERVIEW && config && (
        <InterviewScreen config={config} onBack={handleBackToSetup} />
      )}
    </div>
  );
};

export default App;
