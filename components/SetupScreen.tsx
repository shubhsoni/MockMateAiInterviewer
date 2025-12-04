import React, { useState, useEffect } from 'react';
import { InterviewConfig, Template } from '../types';
import { Video, Mic, Briefcase, FileText, Play, Plus, Trash2, Save, LayoutTemplate } from 'lucide-react';

interface SetupScreenProps {
  onStart: (config: InterviewConfig) => void;
}

const SetupScreen: React.FC<SetupScreenProps> = ({ onStart }) => {
  const [activeTab, setActiveTab] = useState<'quick' | 'templates'>('quick');
  
  // Form State
  const [role, setRole] = useState('Staff MLE at Google');
  const [description, setDescription] = useState('ML system design');
  const [customQuestions, setCustomQuestions] = useState<string[]>([]);
  const [newQuestion, setNewQuestion] = useState('');
  const [templateName, setTemplateName] = useState('');
  
  const [isLoading, setIsLoading] = useState(false);
  const [savedTemplates, setSavedTemplates] = useState<Template[]>([]);

  // Load templates from local storage
  useEffect(() => {
    const saved = localStorage.getItem('mockMateTemplates');
    if (saved) {
      try {
        setSavedTemplates(JSON.parse(saved));
      } catch (e) {
        console.error("Failed to parse templates", e);
      }
    }
  }, []);

  const saveTemplate = () => {
    if (!templateName || !role) return;
    
    const newTemplate: Template = {
      id: Date.now().toString(),
      name: templateName,
      jobRole: role,
      jobDescription: description,
      questions: customQuestions
    };

    const updated = [...savedTemplates, newTemplate];
    setSavedTemplates(updated);
    localStorage.setItem('mockMateTemplates', JSON.stringify(updated));
    setTemplateName('');
    alert('Template saved!');
  };

  const deleteTemplate = (id: string) => {
    const updated = savedTemplates.filter(t => t.id !== id);
    setSavedTemplates(updated);
    localStorage.setItem('mockMateTemplates', JSON.stringify(updated));
  };

  const loadTemplate = (template: Template) => {
    setRole(template.jobRole);
    setDescription(template.jobDescription);
    setCustomQuestions(template.questions);
    setActiveTab('quick'); // Switch to editor view with loaded data
  };

  const addQuestion = () => {
    if (newQuestion.trim()) {
      setCustomQuestions([...customQuestions, newQuestion.trim()]);
      setNewQuestion('');
    }
  };

  const removeQuestion = (index: number) => {
    setCustomQuestions(customQuestions.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!role || !description) return;
    
    setIsLoading(true);
    setTimeout(() => {
        onStart({ 
          jobRole: role, 
          jobDescription: description,
          customQuestions: customQuestions.length > 0 ? customQuestions : undefined
        });
        setIsLoading(false);
    }, 500);
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="max-w-4xl w-full bg-slate-800 rounded-2xl shadow-2xl overflow-hidden border border-slate-700 flex flex-col md:flex-row">
        
        {/* Sidebar / Tabs */}
        <div className="md:w-64 bg-slate-900/50 border-r border-slate-700 p-6 flex flex-col gap-2">
            <div className="flex items-center space-x-2 mb-6 text-white font-bold text-xl">
               <div className="p-1.5 bg-blue-600 rounded-lg">
                 <Video className="w-5 h-5" />
               </div>
               <span>MockMate</span>
            </div>
            
            <button 
              onClick={() => setActiveTab('quick')}
              className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${activeTab === 'quick' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:bg-slate-800'}`}
            >
               <Play className="w-4 h-4" /> New Interview
            </button>
            <button 
              onClick={() => setActiveTab('templates')}
              className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${activeTab === 'templates' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:bg-slate-800'}`}
            >
               <LayoutTemplate className="w-4 h-4" /> Templates
            </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 p-8 bg-slate-800 h-[80vh] overflow-y-auto scrollbar-hide">
          
          {activeTab === 'quick' ? (
            <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl mx-auto">
              <div className="flex justify-between items-center mb-2">
                <h2 className="text-2xl font-bold text-white">Setup Interview</h2>
                <div className="text-xs text-slate-400 flex gap-2">
                   <span className="flex items-center gap-1"><Video className="w-3 h-3 text-green-400"/> Cam</span>
                   <span className="flex items-center gap-1"><Mic className="w-3 h-3 text-green-400"/> Mic</span>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-slate-300 text-sm font-medium mb-2 flex items-center gap-2">
                    <Briefcase className="w-4 h-4" /> Target Role
                  </label>
                  <input
                    type="text"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-600 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="e.g. Product Manager"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-300 text-sm font-medium mb-2 flex items-center gap-2">
                    <FileText className="w-4 h-4" /> Context / Job Description
                  </label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-600 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 outline-none h-24 resize-none"
                    placeholder="Paste job description here..."
                    required
                  />
                </div>

                {/* Custom Questions Section */}
                <div className="bg-slate-900/50 p-4 rounded-xl border border-slate-700">
                   <h3 className="text-slate-300 text-sm font-medium mb-3 flex items-center gap-2">
                      <LayoutTemplate className="w-4 h-4" /> Custom Probing Questions (Optional)
                   </h3>
                   <div className="flex gap-2 mb-3">
                      <input 
                        type="text" 
                        value={newQuestion}
                        onChange={(e) => setNewQuestion(e.target.value)}
                        placeholder="Add a specific question to ask..."
                        className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:border-blue-500 outline-none"
                        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addQuestion())}
                      />
                      <button 
                        type="button" 
                        onClick={addQuestion}
                        className="bg-blue-600/20 text-blue-400 hover:bg-blue-600/40 p-2 rounded-lg transition"
                      >
                        <Plus className="w-5 h-5" />
                      </button>
                   </div>
                   
                   {customQuestions.length > 0 && (
                     <ul className="space-y-2 max-h-40 overflow-y-auto">
                        {customQuestions.map((q, i) => (
                           <li key={i} className="flex justify-between items-start gap-2 bg-slate-800 p-2 rounded text-sm text-slate-300">
                              <span>{i + 1}. {q}</span>
                              <button type="button" onClick={() => removeQuestion(i)} className="text-slate-500 hover:text-red-400">
                                <Trash2 className="w-4 h-4" />
                              </button>
                           </li>
                        ))}
                     </ul>
                   )}
                </div>

                {/* Save Template Option */}
                <div className="flex gap-2 items-center pt-2">
                   <input 
                      type="text" 
                      placeholder="Template Name (to save)"
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value)}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white w-full"
                   />
                   <button 
                     type="button"
                     onClick={saveTemplate}
                     className="flex items-center gap-2 px-4 py-2 bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 rounded-lg text-sm font-medium whitespace-nowrap transition"
                   >
                     <Save className="w-4 h-4" /> Save
                   </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-4 rounded-xl shadow-lg mt-6 flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
              >
                {isLoading ? 'Starting...' : (
                    <>
                        <Play className="w-5 h-5 fill-current" /> Start Interview
                    </>
                )}
              </button>
            </form>
          ) : (
            <div className="max-w-2xl mx-auto">
                <h2 className="text-2xl font-bold text-white mb-6">Saved Templates</h2>
                {savedTemplates.length === 0 ? (
                    <div className="text-center py-12 text-slate-500 bg-slate-900/50 rounded-xl border border-slate-700 border-dashed">
                        <LayoutTemplate className="w-12 h-12 mx-auto mb-3 opacity-50" />
                        <p>No templates saved yet.</p>
                        <p className="text-sm mt-2">Create one in the "New Interview" tab.</p>
                    </div>
                ) : (
                    <div className="grid gap-4">
                        {savedTemplates.map((template) => (
                            <div key={template.id} className="bg-slate-700/50 hover:bg-slate-700 border border-slate-600 p-5 rounded-xl transition group">
                                <div className="flex justify-between items-start mb-2">
                                    <h3 className="font-bold text-lg text-white">{template.name}</h3>
                                    <button onClick={() => deleteTemplate(template.id)} className="text-slate-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition">
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                </div>
                                <p className="text-blue-300 text-sm font-medium mb-1 flex items-center gap-1">
                                    <Briefcase className="w-3 h-3" /> {template.jobRole}
                                </p>
                                <p className="text-slate-400 text-sm mb-4 line-clamp-2">{template.jobDescription}</p>
                                <div className="flex justify-between items-center">
                                    <span className="text-xs text-slate-500 bg-slate-800 px-2 py-1 rounded">
                                        {template.questions.length} Custom Questions
                                    </span>
                                    <button 
                                        onClick={() => loadTemplate(template)}
                                        className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition"
                                    >
                                        Load & Start
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SetupScreen;