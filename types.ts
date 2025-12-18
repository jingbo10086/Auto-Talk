
export enum PersonaType {
  IELTS = 'IELTS Examiner',
  BARISTA = 'Starbucks Barista',
  IMMIGRATION = 'Immigration Officer'
}

export type SpeechSpeed = 0.75 | 1.0 | 1.25;

export interface CorrectionData {
  has_error: boolean;
  original_text: string;
  corrected_text: string;
  explanation: string;
}

export interface AIResponse {
  role_status: 'active' | 'idle';
  current_persona: string;
  spoken_response: string;
  correction_data: CorrectionData;
  suggested_reply: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  correction?: CorrectionData;
  suggested?: string;
  timestamp: number;
  isLoadingAudio?: boolean; // 新增：标记AI回复是否正在加载语音
}

export interface PersonaConfig {
  id: PersonaType;
  name: string;
  icon: string;
  description: string;
  systemPrompt: string;
  voice: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
  color: string;
}
