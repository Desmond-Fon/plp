// src/types/app.ts
export type MessageType = "error" | "success" | "";

export interface MessageState {
  type: MessageType;
  text: string;
}

export interface FormState {
  firstName: string;
  surname: string;
  email: string;
  phone: string;
  state: string;
  localGovernment: string;
}

export type FormErrors = Partial<Record<keyof FormState, string>>;
