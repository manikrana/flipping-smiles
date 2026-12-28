// The Flipping Smiles logo page and "The End" page every new book starts with.
// They carry nothing story-specific, so all books share the same two files;
// generating a page inside a book saves a new file and never touches these.
export const STANDARD_PAGES = {
  brand: {
    image: "story-brand-page/852dde19-9086-4602-8884-7b630fcd241c/brand-1796185554930.jpg",
    prompt: "Flipping smiles logo within a thin decorative line art with vines and leaves, surrounded by a beautiful border",
  },
  end: {
    image: "story-end-page/852dde19-9086-4602-8884-7b630fcd241c/end-1796185458717.jpg",
    prompt: "Delicate line art with vines and leaves, framing the word \"The End\"",
  },
} as const;
