// A Windows `.cmd` / `.bat` shim is run through `cmd.exe`, never directly. `/s /c` strips the
// outer quote pair from the command line, so the line needs one of its own; Node must then pass
// it through verbatim, or a path such as `C:\Program Files\pnpm.cmd` loses everything after the
// first space. Paths and args never carry quotes here; only whitespace is escaped.
export function windowsShim(command, args, comspec = process.env.ComSpec ?? "cmd.exe") {
  const line = [command, ...args].map(quote).join(" ");
  return {
    command: comspec,
    args: ["/d", "/s", "/c", `"${line}"`],
    windowsVerbatimArguments: true,
  };
}

function quote(value) {
  return /\s/.test(value) ? `"${value}"` : value;
}
