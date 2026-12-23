export type ModelKey = "flash" | "pro";

export interface User {
  id: number;
  username: string;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface ModelOption {
  key: ModelKey;
  name: string;
}

export interface PublicConfig {
  models: ModelOption[];
  llm_mode: string;
  search_mode: string;
  search_available: boolean;
}

export interface SourceItem {
  index: number;
  title: string;
  url: string;
  snippet: string;
}

export interface Message {
  id: number;
  role: "user" | "assistant";
  content: string;
  reasoning: string | null;
  sources: SourceItem[] | null;
  model_key: ModelKey | null;
  thinking_enabled: boolean;
  web_search_enabled: boolean;
  status: "completed" | "stopped" | "error";
  created_at: string;
}

export interface Conversation {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ConversationDetail extends Conversation {
  messages: Message[];
}

export interface ChatMessageView extends Message {
  pending?: boolean;
  error?: string;
  notice?: string;
}

export type ChatStreamEvent =
  | { type: "title"; title: string }
  | { type: "reasoning"; text: string }
  | { type: "sources"; items: SourceItem[] }
  | { type: "notice"; message: string }
  | { type: "content"; text: string }
  | { type: "done"; message_id: number }
  | { type: "stopped"; message_id: number | null }
  | { type: "error"; message: string };
