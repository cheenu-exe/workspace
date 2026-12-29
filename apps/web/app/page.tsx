import { Status } from "./status";

export default function Home() {
  return (
    <main className="mx-auto mt-24 max-w-md rounded border border-border bg-surface p-6">
      <h1 className="mb-3 text-base font-semibold">Cheenu&apos;s Workspace</h1>
      <Status />
    </main>
  );
}
