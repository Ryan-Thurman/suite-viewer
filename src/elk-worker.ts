// ELK's own worker build: it registers `self.onmessage` when loaded without a
// document, and the elk adapter talks to it. Running ELK here keeps the layered
// layout off the main thread and its ~1.3 MB engine out of the page chunk.
//
//   import ElkWorker from "suite-viewer/elk-worker?worker"; // Vite
//   createElkAdapter({ workerFactory: () => new ElkWorker() });
import "elkjs/lib/elk-worker.min.js";
