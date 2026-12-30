import { useEffect, useRef, useState, useMemo } from "react";
import {
  ArrowRight,
  CaretDown,
  Check,
  DeviceMobile,
  FolderOpen,
  ListDashes,
  MagnifyingGlass,
  Plug,
  Plus,
  SquaresFour,
  X,
} from "@phosphor-icons/react";
import { liveQuery } from "dexie";
import { db, createNotebook, deleteNotebook, touchNotebook } from "../lib/db";
import { exportNotebook, openNotebookText, readNotebookFileNative } from "../lib/backup";
import { isTauri } from "../lib/desktop";
import { ReceiveFromDeviceDialog, SendToDeviceDialog } from "../studio/DeviceTransfer";
import type { Notebook } from "../lib/types";
import { Modal, Field, inputCls, btnLamp, btnGhost, notebookCovers, timeAgo } from "../studio/ui";
import { examCountdown } from "../lib/exam";
import { useBackupReminder } from "../lib/backupStatus";
import StudyDashboard from "../studio/StudyDashboard";
import ReviewDueStrip from "../studio/ReviewDueStrip";
import NotebookCard, { type NotebookCardData } from "../studio/NotebookCard";
import { Button, Empty, IconButton, Input, Menu, Segmented } from "../ui";
import "../studio/shelf.css";
import { ICON } from "../ui/iconScale";

type SortOption = "recent" | "az" | "oldest" | "sources";
const SORT_LABEL: Record<SortOption, string> = {
  recent: "Most recent",
  az: "Alphabetical",
  oldest: "Oldest",
  sources: "Most sources",
};

export default function DeskHome({
  needsSetup,
  onSetup,
  onOpenResume,
  onOpenWork,
  onNew: _onNew,
  onSettings,
}: {
  needsSetup: boolean;
  onSetup: () => void;
  resume: Notebook | null;
  modelLabel: string;
  onOpenResume: (id: string) => void;
  onOpenWork: (notebookId: string, generationId: string) => void;
  onNew: () => void;
  onImport: () => void;
  onSettings: () => void;
}) {
  const needsBackup = useBackupReminder();

  const [notebooks, setNotebooks] = useState<NotebookCardData[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [sortOption, setSortOption] = useState<SortOption>("recent");
  const [searchQuery, setSearchQuery] = useState("");

  // Dialog states
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createPending, setCreatePending] = useState(false);
  const [createError, setCreateError] = useState("");
  const [newNotebookName, setNewNotebookName] = useState("");
  const [renamingNotebook, setRenamingNotebook] = useState<Notebook | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Live query for notebooks and their source counts
  useEffect(() => {
    const sub = liveQuery(async () => {
      const allNotebooks = await db.notebooks.toArray();
      const allSources = await db.sources.toArray();

      const sourceCountMap = new Map<string, number>();
      for (const s of allSources) {
        sourceCountMap.set(s.notebookId, (sourceCountMap.get(s.notebookId) ?? 0) + 1);
      }

      return allNotebooks.map((nb) => ({
        ...nb,
        sourceCount: sourceCountMap.get(nb.id) ?? 0,
      }));
    }).subscribe({
      next: (items) => {
        setNotebooks(items);
        setLoadError(false);
      },
      error: () => setLoadError(true),
    });

    return () => sub.unsubscribe();
  }, []);

  // Filtered & sorted notebooks
  const processedNotebooks = useMemo(() => {
    let list = [...notebooks];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((nb) => nb.name.toLowerCase().includes(q));
    }

    switch (sortOption) {
      case "recent":
        list.sort((a, b) => b.updatedAt - a.updatedAt);
        break;
      case "az":
        list.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "oldest":
        list.sort((a, b) => a.updatedAt - b.updatedAt);
        break;
      case "sources":
        list.sort((a, b) => b.sourceCount - a.sourceCount);
        break;
    }

    return list;
  }, [notebooks, searchQuery, sortOption]);

  const covers = useMemo(() => notebookCovers(notebooks), [notebooks]);
  const latest = notebooks.reduce<NotebookCardData | null>((a, b) => (a && a.updatedAt >= b.updatedAt ? a : b), null);

  const openCreateModal = () => {
    setNewNotebookName("");
    setCreateError("");
    setCreateModalOpen(true);
  };

  const handleCreate = async () => {
    const trimmed = newNotebookName.trim();
    if (!trimmed || createPending) return;
    setCreatePending(true);
    setCreateError("");

    let nb: Notebook;
    try {
      nb = await createNotebook(trimmed);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "The notebook could not be created.");
      setCreatePending(false);
      return;
    }

    setCreateModalOpen(false);
    setNewNotebookName("");
    setCreatePending(false);
    onOpenResume(nb.id);
  };

  const handleRename = async () => {
    if (!renamingNotebook) return;
    const trimmed = renameDraft.trim();
    if (!trimmed) return;
    await db.notebooks.update(renamingNotebook.id, { name: trimmed, nameEditedAt: Date.now() });
    await touchNotebook(renamingNotebook.id);
    setRenamingNotebook(null);
    setRenameDraft("");
  };

  const handleDelete = async (id: string) => {
    await deleteNotebook(id);
    setDeletingId(null);
  };

  // An exported notebook opens straight away; a full backup merges in and
  // the live query picks it up.
  const [fileNotice, setFileNotice] = useState("");
  const [sending, setSending] = useState<Notebook | null>(null);
  const [receiving, setReceiving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const openFileText = async (text: string | null) => {
    if (text === null) return;
    setFileNotice("");
    try {
      const opened = await openNotebookText(text);
      if (opened.kind === "notebook") onOpenResume(opened.notebookId);
      else setFileNotice(`Restored ${opened.count.toLocaleString()} items from the backup.`);
    } catch (error) {
      setFileNotice(error instanceof Error ? error.message : "That file could not be opened.");
    }
  };
  const pickFile = () => {
    if (!isTauri()) {
      fileRef.current?.click();
      return;
    }
    readNotebookFileNative()
      .then(openFileText)
      .catch(() => setFileNotice("That file could not be read."));
  };

  return (
    <main aria-label="Comtus Desktop Home" className="desk-home shelf-page flex-1 overflow-y-auto">
      <div className="shelf-desk theme-desk">
        <div className="shelf-intro shelf-content">
          <h1>Your study desk</h1>
          {notebooks.length > 0 && (
            <div className="shelf-intro-actions">
              <Button variant="secondary" icon={<FolderOpen size={ICON.lg} aria-hidden="true" />} onClick={pickFile}>
                Open a file
              </Button>
              <Button variant="secondary" icon={<DeviceMobile size={ICON.lg} aria-hidden="true" />} onClick={() => setReceiving(true)}>
                From another device
              </Button>
              <Button variant={notebooks.length > 1 ? "secondary" : "primary"} icon={<Plus size={ICON.lg} aria-hidden="true" />} onClick={openCreateModal}>
                New notebook
              </Button>
            </div>
          )}
        </div>
      </div>

      <div className="shelf-content desk-home-body">
        <input
          ref={fileRef}
          type="file"
          hidden
          accept=".json,application/json"
          aria-label="Notebook file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void file.text().then(openFileText);
          }}
        />
        {fileNotice && <p role="status" className="shelf-file-note">{fileNotice}</p>}
        {loadError && (
          <p role="alert" className="shelf-error">The desk could not read your library. No data was removed.</p>
        )}

        {notebooks.length === 0 ? (
          !loadError && <StartHero onCreate={openCreateModal} onOpenFile={pickFile} />
        ) : (
          <div className="shelf-board">
            {latest && notebooks.length > 1 && (
              <section className="shelf-resume" aria-label="Continue studying">
                <div className="shelf-resume-copy">
                  <p>Last opened {timeAgo(latest.updatedAt)}</p>
                  <h2>{latest.name}</h2>
                  <p>
                    <span>{latest.sourceCount} {latest.sourceCount === 1 ? "source" : "sources"}</span>
                    {examCountdown(latest) && <mark>{examCountdown(latest)}</mark>}
                  </p>
                </div>
                <Button iconEnd={<ArrowRight size={ICON.lg} aria-hidden="true" />} onClick={() => onOpenResume(latest.id)}>
                  Continue studying
                </Button>
              </section>
            )}

            <div className="shelf-today">
              <StudyDashboard notebooks={notebooks} onReview={onOpenWork} />
              <ReviewDueStrip onReview={onOpenWork} />
            </div>

            <section className="shelf-collection" aria-labelledby="desk-collection-title">
              <div className="shelf-toolbar">
                <h2 id="desk-collection-title">Notebooks <span>{notebooks.length}</span></h2>
                {notebooks.length > 1 && (
                  <>
                    <div className="shelf-search">
                      <MagnifyingGlass size={ICON.lg} aria-hidden="true" />
                      <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search notebooks"
                        aria-label="Search notebooks"
                      />
                      {searchQuery && (
                        <IconButton aria-label="Clear search" className="shelf-search-clear" onClick={() => setSearchQuery("")}>
                          <X size={ICON.md} aria-hidden="true" />
                        </IconButton>
                      )}
                    </div>
                    <Menu
                      align="end"
                      aria-label="Sort notebooks"
                      trigger={
                        <Button variant="secondary" iconEnd={<CaretDown size={ICON.sm} weight="bold" aria-hidden="true" />} aria-label={`Sort: ${SORT_LABEL[sortOption]}`}>
                          {SORT_LABEL[sortOption]}
                        </Button>
                      }
                      items={(Object.keys(SORT_LABEL) as SortOption[]).map((id) => ({
                        key: id,
                        label: SORT_LABEL[id],
                        icon: <Check size={ICON.md} aria-hidden="true" className={sortOption === id ? undefined : "invisible"} />,
                        onSelect: () => setSortOption(id),
                      }))}
                    />
                    <Segmented
                      aria-label="View"
                      value={viewMode}
                      onChange={setViewMode}
                      options={[
                        { value: "grid", label: "Grid", icon: <SquaresFour size={ICON.lg} aria-hidden="true" /> },
                        { value: "list", label: "List", icon: <ListDashes size={ICON.lg} aria-hidden="true" /> },
                      ]}
                    />
                  </>
                )}
              </div>

              {processedNotebooks.length === 0 ? (
                <Empty
                  title="No notebooks found"
                  body="Try another title or clear your search to return to your shelf."
                  action={<Button variant="secondary" onClick={() => setSearchQuery("")}>Clear search</Button>}
                />
              ) : (
                <ul className="shelf-grid" data-view={viewMode} aria-label="Notebooks">
                  {processedNotebooks.map((nb) => (
                    <li key={nb.id}>
                      <NotebookCard
                        notebook={nb}
                        cover={covers.get(nb.id)}
                        onOpen={onOpenResume}
                        onRename={(notebook) => {
                          setRenamingNotebook(notebook);
                          setRenameDraft(notebook.name);
                        }}
                        onExport={(notebook) => void exportNotebook(notebook).catch(() => undefined)}
                        onSend={setSending}
                        onDelete={setDeletingId}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {needsBackup && (
          <p className="shelf-file-note">Your latest work needs a backup. <button type="button" className="shelf-start-open" onClick={onSettings}>Open settings</button></p>
        )}
        {needsSetup && (
          <aside className="shelf-model-setup" aria-label="Model setup">
            <Plug size={ICON.xl} aria-hidden="true" />
            <p>
              <strong>No model connected yet.</strong>
              <span>A local model keeps every answer on this machine. Hosted Claude is a one-time pass.</span>
            </p>
            <Button variant="ghost" onClick={onSettings}>Connect online</Button>
            <Button variant="secondary" onClick={onSetup}>Set up a local model</Button>
          </aside>
        )}
      </div>

      {/* Create Notebook Modal */}
      <Modal
        open={createModalOpen}
        onClose={() => {
          if (!createPending) setCreateModalOpen(false);
        }}
        title="Create new notebook"
      >        <div className="space-y-5">
          <Field label="Notebook name" hint="e.g. Comparison of Android 15 and iOS 18, Cellular Biology, etc.">
            <input
              data-autofocus
              value={newNotebookName}
              onChange={(e) => setNewNotebookName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleCreate();
                }
              }}
              placeholder="Enter notebook title"
              className={inputCls}
              disabled={createPending}
            />
          </Field>
          {createError && (
            <p role="alert" className="text-small leading-relaxed text-rust">
              {createError}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button
              className={btnGhost}
              onClick={() => setCreateModalOpen(false)}
              disabled={createPending}
            >
              Cancel
            </button>
            <button
              className={btnLamp}
              onClick={() => void handleCreate()}
              disabled={createPending || !newNotebookName.trim()}
            >
              {createPending ? "Creating…" : "Create notebook"}
            </button>
          </div>
        </div>
      </Modal>

      {/* Rename Notebook Modal */}
      <Modal
        open={renamingNotebook !== null}
        onClose={() => setRenamingNotebook(null)}
        title="Rename notebook"
      >
        <div className="space-y-5">
          <Field label="Notebook name">
            <input
              data-autofocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void handleRename()}
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end gap-3">
            <button className={btnGhost} onClick={() => setRenamingNotebook(null)}>
              Cancel
            </button>
            <button
              className={btnLamp}
              onClick={() => void handleRename()}
              disabled={!renameDraft.trim()}
            >
              Save changes
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={deletingId !== null}
        onClose={() => setDeletingId(null)}
        title="Delete notebook"
      >
        <div className="space-y-4">
          <p className="text-body leading-relaxed text-muted">
            Are you sure you want to delete this notebook? All sources, notes, and study history inside it will be permanently deleted from this device.
          </p>
          <div className="flex justify-end gap-3 pt-2">
            <button className={btnGhost} onClick={() => setDeletingId(null)}>
              Cancel
            </button>
            <button
              onClick={() => deletingId && void handleDelete(deletingId)}
              className="rounded-[var(--radius-control)] bg-rust px-4 py-2 text-small font-medium text-white hover:brightness-110 active:translate-y-px transition-all"
            >
              Delete permanently
            </button>
          </div>
        </div>
      </Modal>

      {sending && <SendToDeviceDialog notebook={sending} onClose={() => setSending(null)} />}
      {receiving && (
        <ReceiveFromDeviceDialog
          onClose={() => setReceiving(false)}
          onReceived={(result) => {
            setReceiving(false);
            onOpenResume(result.notebookId);
          }}
        />
      )}
    </main>
  );
}

/** An empty desk: the web shelf's first page, with the desktop's own ways in. */
function StartHero({ onCreate, onOpenFile }: { onCreate: () => void; onOpenFile: () => void }) {
  return (
    <section className="shelf-start" aria-labelledby="desk-start-title">
      <div className="shelf-start-copy">
        <h2 id="desk-start-title">What are you studying?</h2>
        <p>Give each course or exam its own notebook. Name it now and add the material as you go.</p>
        <Button icon={<Plus size={ICON.lg} aria-hidden="true" />} onClick={onCreate}>New notebook</Button>
      </div>
      <ol className="shelf-start-steps" aria-label="How a notebook works">
        <li>
          <h3>Add your sources</h3>
          <p>Documents, links, or your own notes. Drag them anywhere in the window.</p>
        </li>
        <li>
          <h3>Talk it through</h3>
          <p>Ask questions and follow answers back to the passage they came from.</p>
        </li>
        <li>
          <h3>Make it stick</h3>
          <p>Turn the material into quizzes, flashcards, and a study plan.</p>
        </li>
      </ol>
      <div className="shelf-start-open-row">
        <span>Already have a notebook?</span>
        <button type="button" className="shelf-start-open" onClick={onOpenFile}>Open its file</button>
      </div>
    </section>
  );
}
