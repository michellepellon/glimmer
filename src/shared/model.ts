export type Person = { id: string; name: string };
export type Employee = Person & { manager: boolean; birthday: string | null; hired: string | null };
export type Limits = { employeePoints: number; managerPoints: number };
export type Recognition = {
  id: string;
  sender: string;
  recipient: string;
  value: string;
  message: string;
  points: number;
};
export type Entry = Recognition & { createdAt: string };
export type Milestone = Person & { date: string; years: number | null };

export interface Dashboard {
  companyName: string;
  me: Person & { admin: boolean; manager: boolean };
  people: Person[];
  values: string[];
  feed: Entry[];
  history: Entry[];
  milestones: Milestone[];
  allowance: number;
  given: number;
  received: number;
  today: string;
}

export interface AdminData extends Limits {
  companyName: string;
  employees: Employee[];
  values: string[];
}
