export type InputItem =
  | {
      type: 'text' | 'password' | 'email';
      id: string;
      label: string;
      value?: string;
      placeholder?: string;
      required?: boolean;
      checked?: never;
      options?: never;
      onChange?: (event: Event) => void;
    }
  | {
      type: 'select';
      id: string;
      label: string;
      value?: string;
      options: { value: string; label: string }[];
      required?: boolean;
      placeholder?: never;
      checked?: never;
      onChange?: (event: Event) => void;
    }
  | {
      type: 'checkbox';
      id: string;
      label: string;
      checked?: boolean;
      required?: boolean;
      value?: never;
      placeholder?: never;
      options?: never;
      onChange?: (event: Event) => void;
    };

export interface TabItem {
    id: string;
    text: string;
    active: boolean;
}
