// How much of this machine local verification may take, so a run leaves the PC usable.
// Parallelism used to follow the core count alone; on a many-core PC with 16 GB that meant three
// Cargo builds and six browsers at once, and the desktop swapped until the run ended.
import { availableParallelism, constants, setPriority, totalmem } from "node:os";

const GB = 1024 ** 3;

export function machine() {
  return { cores: availableParallelism(), memoryGb: totalmem() / GB };
}

/** Runs this process, and the compilers and browsers it starts, below the apps in use. */
export function yieldToDesktop() {
  try {
    setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    // Best effort: the run still works at normal priority.
  }
}

/** Compiler processes per Cargo build; one rustc of this crate can take 1–2 GB. */
export function cargoJobs({ cores, memoryGb }) {
  return Math.max(1, Math.min(Math.floor(cores / 4), Math.floor(memoryGb / 5)));
}

/** Whether the Cargo builds may run side by side; below 32 GB they run one after another. */
export function parallelCargo({ memoryGb }) {
  return memoryGb >= 32;
}

/** Headless browsers for regression pages, each with its renderer and GPU process. */
// Measured on a 20-core/16 GB PC: four workers stayed around 7 GB including the shared Vite
// process and finished the suite; a fifth left only ~1.4 GB free, every page ran ~1.5x slower
// and the first wave hit the 120s timeout. Three-quarters of the cores and 4 GB per worker
// keep a 4-core CI runner at three browsers and a 16 GB PC at four.
export function browserWorkers({ cores, memoryGb = Infinity }) {
  return Math.max(1, Math.min(6, Math.floor(cores * 0.75), Math.round(memoryGb / 4)));
}
