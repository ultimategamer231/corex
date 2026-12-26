// What search engines and new visitors read about each tool: the title and description for
// Google, how it works in three steps, and questions with answers. Every sentence is true
// for the tool as it is; change it together with the tool.
import type { PdfJobId } from "./pdf";
import type { ToolId } from "./tools";

export type Question = { q: string; a: string };
export type About = {
  /** At most 46 letters: Google shows about 60, and " | Corex Tools" follows. */
  title: string;
  /** At most 160 letters. */
  description: string;
  steps: readonly [string, string, string];
  questions: readonly Question[];
};

const line: Question = {
  q: "Is it free?",
  a: "Yes, the whole tool. Without an account your download has one small line at the bottom: “Made with Corex Tools, tools.corexlr.com”. With a free account the line is gone. You need only a name, an email address and the code we send you.",
};

export const about: Record<ToolId, About> = {
  qr: {
    title: "Free QR code maker: WhatsApp, Wi‑Fi, posters",
    description:
      "Make a QR code for WhatsApp, a website, Wi‑Fi or a contact card on your phone. Add your logo, then print a poster or table cards. Free, no account needed.",
    steps: [
      "Choose what people get when they scan, such as your WhatsApp chat, and type your number or address.",
      "Pick a color and add your logo. The tool scans the code itself and tells you if a phone could not read it.",
      "Take it as an A4 poster, table cards or a picture. Every word on the poster can be changed.",
    ],
    questions: [
      {
        q: "Does the code stop working after some time?",
        a: "No. Your number or address stands in the code itself, so it works as long as that number or address works. Scans do not pass through Corex, and we do not count them.",
      },
      {
        q: "Can I change a code that is already printed?",
        a: "No. When your number or address changes, make a new code and print it again. Test one print with your own phone before you print many.",
      },
      {
        q: "Is it safe to put my Wi‑Fi password in a code?",
        a: "Everyone who scans the code can join and can also read the password. Use it for the Wi‑Fi of your guests, and change the password from time to time.",
      },
      line,
    ],
  },
  invoices: {
    title: "Free invoice and receipt maker for Liberia",
    description:
      "Make an invoice or receipt on your phone in US or Liberian dollars, with your logo. Send the PDF by WhatsApp or print it. Free, no account needed.",
    steps: [
      "Type your business once. Next time it is already there.",
      "Add the customer and what they bought. The tool works out the total and writes the amount in words.",
      "Choose one of 12 looks, then send the PDF by WhatsApp or print it. When the customer pays, one tap turns the invoice into a receipt.",
    ],
    questions: [
      {
        q: "Can I write an invoice in Liberian dollars?",
        a: "Yes, in US dollars or in Liberian dollars. The total can also be shown in the other currency, with the rate that you type. The two are never added together.",
      },
      {
        q: "Who can see my customers and prices?",
        a: "Only people who use your phone or computer. Your invoices are saved in your browser and are never sent to Corex. So make a backup file from time to time: a lost phone takes its invoices with it.",
      },
      {
        q: "Can I take part of the money now and the rest later?",
        a: "Yes. Make a receipt for each payment. The next receipt for the same invoice starts with what is still open.",
      },
      line,
    ],
  },
  cv: {
    title: "Free CV maker: get it as PDF or Word",
    description:
      "Write your CV on your phone, one step at a time, with examples and help with the words. 16 looks. Download it as a PDF or for Word. Free, no account needed.",
    steps: [
      "Fill in one step at a time: your work, your school, your skills. Each step has examples, and you can leave out what you do not need.",
      "Choose one of 16 looks. Your words stay the same when you change the look.",
      "Download the PDF to send by email or WhatsApp, or the Word file to change it later.",
    ],
    questions: [
      {
        q: "I never had a job. What do I write?",
        a: "Start with your school and your skills, then add what you did for others: church work, helping in a shop, looking after children. There are looks made for a first job, and the form gives you words to tap.",
      },
      {
        q: "Should I write my religion, tribe or ID number?",
        a: "No. An employer does not need them to choose you, and an ID number can be misused. The form does not ask for them.",
      },
      {
        q: "Can I change my CV later?",
        a: "Yes. On your own phone or computer it is saved while you type, so you can open it again. On a shared computer, download the Word file and keep it with you.",
      },
      line,
    ],
  },
  pdf: {
    title: "Free PDF tools: join, split, photos to PDF",
    description:
      "Join PDF files, split them, put pages in order, turn photos into one PDF or pages into pictures. Your file stays on your phone. Free, no account needed.",
    steps: [
      "Choose the job and open your file. It is not uploaded: your phone does the work.",
      "Tap the pages you want to move, turn, take out or keep. You can undo every change.",
      "Look at the new file, then download it or send it by WhatsApp. Your first file stays as it was.",
    ],
    questions: [
      {
        q: "Does Corex get to see my file?",
        a: "No. The file is opened in your browser and never sent. You can test it: open a PDF once, switch the internet off and do the job again. It still works.",
      },
      {
        q: "How large can a file be?",
        a: "Up to 50 MB and 200 pages for one job, all files together. From photos you can make one PDF with up to 40 photos.",
      },
      {
        q: "Can it open a PDF with a password?",
        a: "No. Ask the sender for a copy without a password. When a file only forbids changes but allows printing, you can still turn its pages into pictures.",
      },
      line,
    ],
  },
};

/** The five jobs have a page of their own, because people search for them by name. */
export const aboutJobs: Record<PdfJobId, Omit<About, "questions">> = {
  photos: {
    title: "Photos to PDF: put pictures in one file",
    description:
      "Turn photos of papers into one PDF on your phone. Up to 40 photos, 1, 2 or 4 on a page. The place where a photo was taken is removed. Free, no account needed.",
    steps: [
      "Choose the photos. They are turned the right way up.",
      "Put them in order and choose the paper: one, two or four photos on a page.",
      "Make the PDF. It says nothing about where or with which phone the photos were taken.",
    ],
  },
  order: {
    title: "Put PDF pages in order, turn or delete them",
    description:
      "Move, turn or delete the pages of a PDF on your phone, and add pages from another file. The file is not uploaded. Free, no account needed.",
    steps: [
      "Open the PDF. You see a small picture of every page.",
      "Tap a page to move, turn or delete it, or drag it to its new place. You can also add pages of another file.",
      "Make the new PDF. A page you deleted leaves nothing behind in the file.",
    ],
  },
  join: {
    title: "Join PDF files into one",
    description:
      "Join several PDF files into one on your phone, in the order you choose. Up to 50 MB and 200 pages. The files are not uploaded. Free, no account needed.",
    steps: [
      "Choose the files, all at once or one after the other.",
      "Put them in order with the arrows.",
      "Join them and download the new PDF. The first files stay as they were.",
    ],
  },
  split: {
    title: "Split a PDF: take out the pages you need",
    description:
      "Take pages out of a PDF on your phone, as one new file or one file for each page. The file is not uploaded. Free, no account needed.",
    steps: [
      "Open the PDF.",
      "Tap the pages you need, or type their numbers, such as 1-3, 7.",
      "Get them together in one PDF, or as one PDF for each page.",
    ],
  },
  pictures: {
    title: "PDF to pictures: JPG or PNG for each page",
    description:
      "Turn the pages of a PDF into JPG or PNG pictures on your phone, for WhatsApp or to print. The file is not uploaded. Free, no account needed.",
    steps: [
      "Open the PDF and choose the pages.",
      "Say what the pictures are for: to send and read, or to print.",
      "Save one page, or all of them together in one ZIP file.",
    ],
  },
};
