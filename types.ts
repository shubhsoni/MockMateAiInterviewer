export enum AppState {
  SETUP = 'SETUP',
  INTERVIEW = 'INTERVIEW',
  REVIEW = 'REVIEW',
}

export interface InterviewConfig {
  jobRole: string;
  jobDescription: string;
  customQuestions?: string[];
}

export interface Template {
  id: string;
  name: string;
  jobRole: string;
  jobDescription: string;
  questions: string[];
}

export interface Message {
  id: string;
  role: 'user' | 'interviewer';
  text: string;
  timestamp: number;
}

export interface HistoryItem {
  role: 'user' | 'model';
  text: string;
}