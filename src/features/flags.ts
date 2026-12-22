// Switches for the features that live in src/features/. Off: nothing of the feature is offered or runs, and a
// dock that uses it is drawn as an ordinary dock (its saved options are kept). So this folder can be merged into
// the main line at any time with everything off, and each feature switched on when it is wanted.
export const FEATURES = {
  moveDock: true, // "Move Dock on Screen": drag a dock into place
  arrangeButtons: true, // "Rearrange Dock Buttons": drag a dock's buttons into order
  scrollDock: true, // "Dock Scrolling": a dock of a set length whose buttons scroll inside it
};
