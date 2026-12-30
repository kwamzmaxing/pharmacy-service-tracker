// Ready-made starting points for My journey, by category, for any job or career. Each fills in a form the person then edits:
// nothing here is advice, and numbers to aim for are left for them to choose (except a simple
// "times a day" count, which they can change).
import type { LifeArea } from "./model"

/** habit: done or not. times: done N times a day. avoid: a habit to cut out. number: a figure each day.
 *  project: a goal with milestones and a deadline. target: a goal measured by a number, by a date. */
export type TemplateKind = "habit" | "times" | "avoid" | "number" | "project" | "target"
export type Template = { title: string; kind: TemplateKind; times?: number; unit?: string; dir?: "min" | "max"; days?: number[]; steps?: string[] }
export type Category = { id: string; name: string; area: LifeArea; items: Template[] }

const WEEKDAYS = [1, 2, 3, 4, 5]
export const KIND_NAME: Record<TemplateKind, string> = { habit: "Habit", times: "Habit", avoid: "Cut out", number: "Average", project: "Project", target: "Target" }

export const CATEGORIES: Category[] = [
  { id: "health", name: "Health", area: "health", items: [
    { title: "Drink water", kind: "times", times: 6 },
    { title: "Sleep", kind: "number", unit: "hours", dir: "min" },
    { title: "Take my medicines", kind: "habit" },
    { title: "Eat vegetables", kind: "habit" },
    { title: "Cook a healthy meal", kind: "habit" },
    { title: "Weight", kind: "target", unit: "kg" },
    { title: "Caffeine", kind: "number", unit: "cups", dir: "max" },
    { title: "No alcohol", kind: "avoid" },
    { title: "No smoking", kind: "avoid" },
    { title: "No sugary drinks", kind: "avoid" },
    { title: "Book a health check", kind: "project", steps: ["Find a date", "Book it"] },
  ] },
  { id: "fitness", name: "Fitness", area: "health", items: [
    { title: "Walk", kind: "number", unit: "steps", dir: "min" },
    { title: "Exercise", kind: "habit", days: [1, 3, 5] },
    { title: "Stretch", kind: "habit" },
    { title: "Go to the gym", kind: "habit", days: [1, 3, 5] },
    { title: "Run a 5k", kind: "target", unit: "km" },
    { title: "Swim", kind: "habit", days: [6] },
    { title: "Cycle to work", kind: "habit", days: WEEKDAYS },
    { title: "Sign up for an event", kind: "project", steps: ["Choose an event", "Sign up", "Make a training plan"] },
  ] },
  { id: "wellness", name: "Wellness", area: "health", items: [
    { title: "Meditate", kind: "habit" },
    { title: "Write in a journal", kind: "habit" },
    { title: "Three things I’m grateful for", kind: "habit" },
    { title: "Time outside", kind: "number", unit: "minutes", dir: "min" },
    { title: "Screen time", kind: "number", unit: "hours", dir: "max" },
    { title: "No phone in bed", kind: "avoid" },
    { title: "Take a proper lunch break", kind: "habit", days: WEEKDAYS },
    { title: "How I feel (1 to 10)", kind: "number", unit: "out of 10", dir: "min" },
  ] },
  { id: "productivity", name: "Productivity", area: "career", items: [
    { title: "Plan tomorrow", kind: "habit", days: WEEKDAYS },
    { title: "Do my top priority first", kind: "habit", days: WEEKDAYS },
    { title: "Focused work sessions", kind: "times", times: 3, days: WEEKDAYS },
    { title: "Plan the week", kind: "habit", days: [0] },
    { title: "Clear my inbox", kind: "habit", days: WEEKDAYS },
    { title: "Get up early", kind: "habit" },
    { title: "No social media before work", kind: "avoid" },
    { title: "Work on a side project", kind: "habit", days: [6] },
  ] },
  { id: "career", name: "Career", area: "career", items: [
    { title: "Reflect on what I learned at work", kind: "habit", days: [5] },
    { title: "Read about my field", kind: "habit", days: [1, 4] },
    { title: "Reach out to someone in my network", kind: "times", times: 2, days: WEEKDAYS },
    { title: "Job applications sent", kind: "target", unit: "applications" },
    { title: "Prepare for my appraisal", kind: "project", steps: ["Note what I’ve achieved", "Ask for feedback", "Write down what I’d like next"] },
    { title: "Update my CV", kind: "project", steps: ["List recent roles and skills", "Ask someone to read it", "Send it out"] },
    { title: "Apply for a course", kind: "project", steps: ["Compare courses", "Check the entry requirements", "Apply"] },
    { title: "Ask for a pay rise", kind: "project", steps: ["Find out what the role usually pays", "List what I’ve achieved", "Book a meeting"] },
  ] },
  { id: "money", name: "Money", area: "money", items: [
    { title: "Check my spending", kind: "habit", days: [0] },
    { title: "No spend day", kind: "habit", days: [2, 4] },
    { title: "Log my income and spending", kind: "habit", days: [0] },
    { title: "Save", kind: "target", unit: "£" },
    { title: "Pay off a card", kind: "target", unit: "£ left" },
    { title: "No takeaways", kind: "avoid" },
    { title: "Sort my tax return", kind: "project", steps: ["Gather income and expenses", "Check what I can claim", "File it"] },
    { title: "Review my bills", kind: "project", steps: ["List every bill", "Look for a better deal", "Switch"] },
  ] },
  { id: "education", name: "Learning", area: "growth", items: [
    { title: "Read", kind: "number", unit: "pages", dir: "min" },
    { title: "Practise a language", kind: "habit" },
    { title: "Study", kind: "number", unit: "minutes", dir: "min" },
    { title: "Books read", kind: "target", unit: "books" },
    { title: "Listen to a podcast", kind: "habit", days: WEEKDAYS },
    { title: "Finish a course", kind: "project", steps: ["Choose a course", "Sign up", "Set study times"] },
  ] },
  { id: "hobbies", name: "Hobbies", area: "life", items: [
    { title: "Play music", kind: "habit", days: [2, 4, 6] },
    { title: "Draw or paint", kind: "habit", days: [6] },
    { title: "Cook something new", kind: "habit", days: [0] },
    { title: "Take photos", kind: "habit", days: [6] },
    { title: "Garden", kind: "habit", days: [6, 0] },
    { title: "Plan a trip", kind: "project", steps: ["Choose where", "Book travel", "Book a place to stay"] },
  ] },
  { id: "relationships", name: "Relationships", area: "relationships", items: [
    { title: "Call family", kind: "habit", days: [0] },
    { title: "Message a friend", kind: "habit" },
    { title: "Date night", kind: "habit", days: [5] },
    { title: "Family meal together", kind: "habit" },
    { title: "Phone-free time together", kind: "habit" },
    { title: "Plan a get-together", kind: "project", steps: ["Pick a date", "Invite people", "Book somewhere"] },
  ] },
  { id: "chores", name: "Home", area: "life", items: [
    { title: "Tidy up", kind: "habit" },
    { title: "Wash up", kind: "habit" },
    { title: "Laundry", kind: "habit", days: [3, 0] },
    { title: "Food shop", kind: "habit", days: [6] },
    { title: "Make the bed", kind: "habit" },
    { title: "Declutter a room", kind: "project", steps: ["Pick the room", "Sort keep, give away, bin", "Take things to the charity shop"] },
  ] },
  { id: "business", name: "Business", area: "career", items: [
    { title: "Send invoices", kind: "habit", days: [5] },
    { title: "Chase unpaid invoices", kind: "habit", days: [1] },
    { title: "Contact a new client", kind: "habit", days: WEEKDAYS },
    { title: "Monthly income", kind: "target", unit: "£" },
    { title: "Set up my business", kind: "project", steps: ["Choose a name", "Register it", "Open a business bank account"] },
  ] },
]

export function searchTemplates(q: string) {
  const s = q.trim().toLowerCase()
  if (!s) return []
  return CATEGORIES.flatMap((c) => c.items.filter((t) => t.title.toLowerCase().includes(s)).map((t) => ({ ...t, category: c })))
}
