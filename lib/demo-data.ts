export type DemoStudent = { id: string; name: string; grade: string; campus: string; caseManager: string; status: string };
export type DemoProgress = { id: string; studentId: string; date: string; goal: string; notes: string; accommodations: string };
export type DemoGoal = { id: string; studentId: string; area: string; description: string; target: string; status: string };
export type DemoSection = { id: string; course: string; teacher: string; period: string; campus: string; room: string; type: string };
export type DemoStaff = { id: string; name: string; role: string; campus: string; email: string };
export type DemoState = { students: DemoStudent[]; progress: DemoProgress[]; goals: DemoGoal[]; sections: DemoSection[]; staff: DemoStaff[] };
export const DEMO_SEED: DemoState = {
  students: [
    { id: "S-1001", name: "Avery Bennett", grade: "9", campus: "WHS", caseManager: "Morgan Lee", status: "Active" },
    { id: "S-1002", name: "Jordan Ramirez", grade: "10", campus: "WHS", caseManager: "Morgan Lee", status: "Active" },
    { id: "S-1003", name: "Riley Chen", grade: "11", campus: "WHS", caseManager: "Taylor Brooks", status: "Active" },
    { id: "S-1004", name: "Cameron Davis", grade: "8", campus: "Hall", caseManager: "Jamie Patel", status: "Active" },
    { id: "S-1005", name: "Parker Wilson", grade: "7", campus: "Tison", caseManager: "Jamie Patel", status: "Active" },
    { id: "S-1006", name: "Quinn Foster", grade: "12", campus: "NGC", caseManager: "Taylor Brooks", status: "Active" },
  ],
  goals: [
    { id: "G-201", studentId: "S-1001", area: "Reading", description: "Use context clues to determine the meaning of unfamiliar words.", target: "80% accuracy", status: "In progress" },
    { id: "G-202", studentId: "S-1001", area: "Organization", description: "Use a planner to record and complete assignments.", target: "4 of 5 days", status: "On track" },
    { id: "G-203", studentId: "S-1002", area: "Math", description: "Solve multi-step equations using an organized strategy.", target: "80% accuracy", status: "In progress" },
    { id: "G-204", studentId: "S-1003", area: "Written Expression", description: "Write a structured paragraph with supporting details.", target: "4 of 5 rubric points", status: "On track" },
    { id: "G-205", studentId: "S-1004", area: "Reading", description: "Identify the main idea and two supporting details.", target: "80% accuracy", status: "Needs review" },
    { id: "G-206", studentId: "S-1006", area: "Transition", description: "Identify postsecondary options and complete next steps.", target: "All milestones", status: "In progress" },
  ],
  progress: [
    { id: "P-301", studentId: "S-1001", date: "2026-12-04", goal: "G-201", notes: "Identified word meaning using surrounding context in 8 of 10 opportunities.", accommodations: "Extended time; visual organizer" },
    { id: "P-302", studentId: "S-1002", date: "2026-12-03", goal: "G-203", notes: "Completed multi-step equations with one verbal prompt in 4 of 5 problems.", accommodations: "Calculator; clarified directions" },
    { id: "P-303", studentId: "S-1003", date: "2026-12-02", goal: "G-204", notes: "Paragraph included a topic sentence and three relevant supporting details.", accommodations: "Graphic organizer" },
  ],
  sections: [
    { id: "C-401", course: "English I", teacher: "Morgan Lee", period: "2A", campus: "WHS", room: "A214", type: "General Education" },
    { id: "C-402", course: "Algebra I", teacher: "Taylor Brooks", period: "4A", campus: "WHS", room: "B108", type: "General Education" },
    { id: "C-403", course: "Biology", teacher: "Morgan Lee", period: "3B", campus: "WHS", room: "C202", type: "General Education" },
    { id: "C-404", course: "Inclusion Support", teacher: "Jamie Patel", period: "4A", campus: "WHS", room: "B108", type: "Inclusion" },
    { id: "C-405", course: "US History", teacher: "Taylor Brooks", period: "6A", campus: "NGC", room: "N116", type: "General Education" },
    { id: "C-406", course: "Advisory", teacher: "Jamie Patel", period: "1", campus: "Hall", room: "H101", type: "Advisory" },
  ],
  staff: [
    { id: "T-501", name: "Morgan Lee", role: "Case Manager", campus: "WHS", email: "mlee@example.edu" },
    { id: "T-502", name: "Taylor Brooks", role: "Teacher", campus: "WHS / NGC", email: "tbrooks@example.edu" },
    { id: "T-503", name: "Jamie Patel", role: "Inclusion Specialist", campus: "Hall / Tison", email: "jpatel@example.edu" },
    { id: "T-504", name: "Alex Carter", role: "School Administrator", campus: "WHS", email: "acarter@example.edu" },
  ],
};
