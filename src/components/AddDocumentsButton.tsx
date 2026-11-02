"use client";

// Top-bar shortcut: jumps to the project's Add documents box and opens the file picker.
export default function AddDocumentsButton() {
  return (
    <button type="button" className="btn sm ghostb" onClick={() => {
      document.getElementById("add-documents")?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.getElementById("add-documents-input")?.click();
    }}>Add documents</button>
  );
}
