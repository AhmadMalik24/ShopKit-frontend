"use client";
import { errorMessage } from "@/lib/errors";

import { api, ApiError } from "@/lib/api";
import { useSession } from "./backend-session";
import { useStoreResource, StoreResourceStatus } from "@/hooks/use-store-resource";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Check,
  ChevronDown,
  Columns2,
  Copy,
  CreditCard,
  Eye,
  GripVertical,
  Heading,
  Image as ImageIcon,
  LayoutTemplate,
  Link2,
  MoreHorizontal,
  MousePointer2,
  Palette,
  PanelTop,
  Plus,
  Redo2,
  Save,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
  Type,
  Undo2,
  X,
} from "lucide-react";

type ApiBlock = { id: string; clientId: string; type: string; position: number; config: Record<string, unknown>; styles: Record<string, unknown>; animation: Record<string, unknown>; is_visible: boolean };

type StoreDraft = { revision: number; blocks: ApiBlock[]; pageMetadata: Record<string, unknown>; published: false };
type DraftSave = { key: string; body: string };
type DraftSaveResult = { draft: StoreDraft; savedRevision: number; idMap: Record<string, string>; idempotencyReplayed: boolean };

type BlockType = "hero" | "text" | "image" | "products" | "payment" | "button" | "features" | "columns" | "footer";
type BlockWidth = "full" | "wide" | "half";
type BlockAnimation = "none" | "fade" | "rise" | "float";
type BlockLayout = "stack" | "grid" | "flex";

type EditorSnapshot = { pages: string[]; pageBlocks: Record<string, StoreBlock[]>; currentPage: string };

type StoreBlock = {
  id: string;
  clientId?: string;
  type: BlockType;
  name: string;
  width: BlockWidth;
  title?: string;
  body?: string;
  buttonLabel?: string;
  background?: string;
  animation: BlockAnimation;
  layout: BlockLayout;
  widthPercent?: number;
};

const blockLibrary: { type: BlockType; label: string; description: string; icon: typeof Heading; tone: string }[] = [
  { type: "hero", label: "Hero section", description: "Make a first impression", icon: PanelTop, tone: "purple" },
  { type: "text", label: "Text block", description: "Tell your story", icon: Type, tone: "blue" },
  { type: "image", label: "Image", description: "Showcase your products", icon: ImageIcon, tone: "orange" },
  { type: "products", label: "Product grid", description: "Display your catalog", icon: ShoppingBag, tone: "green" },
  { type: "payment", label: "Payment methods", description: "Stripe, PayPal & more", icon: CreditCard, tone: "teal" },
  { type: "button", label: "Button", description: "Guide your customers", icon: Link2, tone: "pink" },
  { type: "features", label: "Features", description: "Highlight what matters", icon: Star, tone: "yellow" },
  { type: "columns", label: "Side-by-side", description: "Split content into columns", icon: Columns2, tone: "blue" },
  { type: "footer", label: "Footer", description: "Finish your storefront", icon: LayoutTemplate, tone: "slate" },
];

const initialBlocks: StoreBlock[] = [];

function createBlock(type: BlockType): StoreBlock {
  const defaults: Record<BlockType, Omit<StoreBlock, "id" | "type">> = {
    hero: { name: "Hero section", width: "full", title: "Your story starts here", body: "Introduce your brand with a beautiful first impression.", buttonLabel: "Shop collection", background: "lavender", animation: "fade", layout: "stack" },
    text: { name: "Text block", width: "wide", title: "A little about your brand", body: "Share what makes your products special with your customers.", animation: "none", layout: "stack" },
    image: { name: "Image", width: "wide", title: "Add an image", body: "Upload a product or lifestyle image to make this section yours.", background: "sand", animation: "none", layout: "stack" },
    products: { name: "Product grid", width: "full", title: "Featured products", body: "Your products will appear here once you add them.", animation: "rise", layout: "stack" },
    payment: { name: "Payment methods", width: "wide", title: "Secure checkout", body: "Choose the payment methods you want to accept.", animation: "none", layout: "stack" },
    button: { name: "Button", width: "half", title: "Shop now", buttonLabel: "Shop now", background: "ink", animation: "none", layout: "stack" },
    features: { name: "Features", width: "full", title: "Why customers choose you", body: "Highlight the details that make your store stand out.", animation: "rise", layout: "stack" },
    columns: { name: "Side-by-side section", width: "full", title: "Two things worth sharing", body: "Add text, images, or products in either column.", animation: "none", layout: "stack" },
    footer: { name: "Footer", width: "full", title: "Your store name", body: "Add links, social profiles, and contact details.", animation: "none", layout: "stack" },
  };
  return { id: `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, type, ...defaults[type] };
}

function blockPreview(block: StoreBlock) {
  if (block.type === "hero") return <><span className="preview-kicker">New collection</span><strong>{block.title}</strong><p>{block.body}</p><span className="preview-cta">{block.buttonLabel}</span></>;
  if (block.type === "text") return <><strong>{block.title}</strong><p>{block.body}</p></>;
  if (block.type === "image") return <><ImageIcon size={28} /><strong>{block.title}</strong><p>{block.body}</p></>;
  if (block.type === "products") return <><strong>{block.title}</strong><div className="product-placeholder-grid"><i /><i /><i /></div><p>{block.body}</p></>;
  if (block.type === "payment") return <><CreditCard size={24} /><strong>{block.title}</strong><p>{block.body}</p><div className="payment-logos"><span>stripe</span><span>PayPal</span><span>easypaisa</span><span>nayapay</span></div></>;
  if (block.type === "button") return <><span className="button-preview">{block.buttonLabel}</span></>;
  if (block.type === "features") return <><strong>{block.title}</strong><div className="feature-placeholder"><span>✦<small>Quality first</small></span><span>↗<small>Fast delivery</small></span><span>♡<small>Made for you</small></span></div></>;
  if (block.type === "columns") return <><div className="column-placeholder"><span><ImageIcon size={20} /><strong>Visual story</strong><small>Upload an image</small></span><span><Type size={20} /><strong>Tell your story</strong><small>Add a heading</small></span></div></>;
  return <><strong>{block.title}</strong><p>{block.body}</p><div className="footer-placeholder"><span>About</span><span>Contact</span><span>Instagram</span></div></>;
}

export default function StoreBuilder() {
  const resource = useStoreResource<StoreDraft>("/blocks/draft", { revision: 0, blocks: [], pageMetadata: {}, published: false });
  const session = useSession();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const pendingSave = useRef<DraftSave | null>(null);
  const [retryRequired, setRetryRequired] = useState(false);
  const draftStorageKey = `shopkit-builder-save:${session?.user.email}:${session?.tenant?.slug}`;
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(draftStorageKey);
      if (stored) {
        const pending = JSON.parse(stored);
        if (typeof pending.key === "string" && typeof pending.body === "string") {
          pendingSave.current = pending;
          // Restore the exact uncertain operation before permitting another save.
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setRetryRequired(true);
          setSaveError("A previous draft save needs confirmation. Retry to safely confirm that exact save.");
        }
      }
    } catch { /* The current tab still retains its exact request in memory. */ }
  }, [draftStorageKey]);
  const [blocks, setBlocks] = useState<StoreBlock[]>(initialBlocks);
  const [pages, setPages] = useState(["Home page"]);
  const [pageBlocks, setPageBlocks] = useState<Record<string, StoreBlock[]>>({ "Home page": initialBlocks });
  const [currentPage, setCurrentPageState] = useState("Home page");
  const pageRef = useRef("Home page");
  const setCurrentPage = useCallback((page: string) => { pageRef.current = page; setCurrentPageState(page); }, []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"blocks" | "layers">("blocks");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [isPreview, setIsPreview] = useState(false);
  const [draggedType, setDraggedType] = useState<BlockType | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [past, setPast] = useState<EditorSnapshot[]>([]);
  const [future, setFuture] = useState<EditorSnapshot[]>([]);
  const baseline = useRef("");
  const recoveryRead = useRef(false);
  const editRevision = useRef<number | null>(null);
  const recoveryKey = `${draftStorageKey}:edits`;
  const snapshot = (): EditorSnapshot => ({ pages, pageBlocks: { ...pageBlocks, [currentPage]: blocks }, currentPage });
  const fingerprint = (value: EditorSnapshot) => JSON.stringify({ pages: value.pages, pageBlocks: value.pageBlocks });
  const checkpoint = () => { setPast(value => [...value.slice(-99), snapshot()]); setFuture([]); setDirty(true); setSaved(false); };
  const restore = (value: EditorSnapshot) => {
    setPages(value.pages); setPageBlocks(value.pageBlocks); setCurrentPage(value.currentPage);
    setBlocks(value.pageBlocks[value.currentPage] || []); setSelectedId(null);
    const changed = fingerprint(value) !== baseline.current;
    setDirty(changed); setSaved(!changed);
  };
  const undo = () => {
    if (saving || retryRequired || !past.length) return;
    setFuture(value => [snapshot(), ...value]); restore(past[past.length - 1]); setPast(value => value.slice(0, -1));
  };
  const redo = () => {
    if (saving || retryRequired || !future.length) return;
    setPast(value => [...value, snapshot()]); restore(future[0]); setFuture(value => value.slice(1));
  };

  useEffect(() => {
    if (!dirty || resource.loading) {
      if (!dirty && !resource.loading && baseline.current) { try { sessionStorage.removeItem(recoveryKey); } catch { /* Storage may be blocked. */ } }
      return;
    }
    const value = { pages, pageBlocks: { ...pageBlocks, [currentPage]: blocks }, currentPage };
    let stored = false;
    try { sessionStorage.setItem(recoveryKey, JSON.stringify({ revision: editRevision.current ?? resource.data.revision, value })); stored = true; } catch { /* Warn before leaving when recovery storage is unavailable. */ }
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const guardNavigation = (event: MouseEvent) => {
      if (stored || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!anchor || anchor.getAttribute("target") === "_blank" || anchor.hasAttribute("download")) return;
      if (!window.confirm("Browser storage is unavailable. Leave this page and lose unsaved edits? Save or download your edits first to keep them.")) { event.preventDefault(); event.stopImmediatePropagation(); }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", guardNavigation, true);
    return () => { window.removeEventListener("beforeunload", warn); document.removeEventListener("click", guardNavigation, true); };
  }, [dirty, pages, pageBlocks, currentPage, blocks, recoveryKey, resource.loading, resource.data.revision]);


  useEffect(() => {
    if (resource.loading || resource.error) return;
    const mapped = resource.data.blocks.slice().sort((a,b) => a.position-b.position).map(block => {
      const types: Record<string, BlockType> = { hero: "hero", products: "products", about: "text", testimonials: "features", contact: "payment", footer: "footer", gallery: "image", cta: "button" };
      const type = blockLibrary.some(item => item.type === block.config._builderType) ? block.config._builderType as BlockType : types[block.type] || "text";
      const defaults = createBlock(type);
      return { ...defaults, id: block.id, clientId: block.clientId, name: typeof block.config._builderName === "string" ? block.config._builderName : defaults.name, title: typeof block.config.title === "string" ? block.config.title : defaults.title, body: typeof block.config.body === "string" ? block.config.body : defaults.body, buttonLabel: typeof block.config.buttonLabel === "string" ? block.config.buttonLabel : defaults.buttonLabel,
        width: (["full", "wide", "half"].includes(String(block.styles.width)) ? block.styles.width : defaults.width) as BlockWidth,
        layout: (["stack", "grid", "flex"].includes(String(block.styles.layout)) ? block.styles.layout : defaults.layout) as BlockLayout,
        background: typeof block.styles.background === "string" ? block.styles.background : defaults.background,
        widthPercent: typeof block.styles.widthPercent === "number" ? block.styles.widthPercent : undefined,
        animation: (["none", "fade", "rise", "float"].includes(String(block.animation.type)) ? block.animation.type : defaults.animation) as BlockAnimation };
    });
    const grouped: Record<string, StoreBlock[]> = { "Home page": [] };
    const storedPages = resource.data.pageMetadata.pages;
    if (Array.isArray(storedPages)) for (const page of storedPages) if (typeof page === "string") grouped[page] ||= [];
    mapped.forEach(block => { const original = resource.data.blocks.find(b => b.id === block.id); const page = typeof original?.config._builderPage === "string" ? original.config._builderPage : "Home page"; (grouped[page] ||= []).push(block); });
    // External API data hydrates the editable draft once per resource update.
    const activePage = Object.hasOwn(grouped, pageRef.current) ? pageRef.current : "Home page";
    const canonical: EditorSnapshot = { pages: Object.keys(grouped), pageBlocks: grouped, currentPage: activePage };
    baseline.current = JSON.stringify({ pages: canonical.pages, pageBlocks: canonical.pageBlocks });
    let next = canonical;
    let recovered = false;
    let recoveryNotice = "";
    editRevision.current = resource.data.revision;
    if (!recoveryRead.current) {
      recoveryRead.current = true;
      try {
        const raw = sessionStorage.getItem(recoveryKey);
        const stored = raw ? JSON.parse(raw) : null;
        if (stored && Number.isInteger(stored.revision) && Array.isArray(stored.value?.pages)
          && stored.value.pages.every((page: unknown) => typeof page === "string" && Array.isArray(stored.value.pageBlocks?.[page as string]))
          && stored.value.pages.includes(stored.value.currentPage)) {
          next = stored.value; recovered = true; editRevision.current = stored.revision;
          recoveryNotice = stored.revision === resource.data.revision ? "Your unsaved edits were restored. Review and save when ready." : "Unsaved edits were restored, but the server draft has changed. Download your edits before resolving the conflict.";
        }
      } catch { /* Invalid recovery data never prevents loading the canonical draft. */ }
    }
    setPages(next.pages); setPageBlocks(next.pageBlocks); setCurrentPage(next.currentPage); setBlocks(next.pageBlocks[next.currentPage]);
    setPast([]); setFuture([]); setDirty(recovered); setSelectedId(null);
    if (recoveryNotice) setSaveError(recoveryNotice);
  }, [resource.data, resource.loading, resource.error, setCurrentPage, recoveryKey]);

  const selected = blocks.find((block) => block.id === selectedId) ?? null;
  const selectedIndex = selected ? blocks.findIndex((block) => block.id === selected.id) : -1;

  const addBlock = (type: BlockType) => {
    if (saving || retryRequired || resource.loading) return;
    checkpoint();
    const next = createBlock(type);
    setBlocks((current) => {
      if (selected?.layout !== "stack" && selectedIndex >= 0) {
        return [...current.slice(0, selectedIndex + 1), next, ...current.slice(selectedIndex + 1)];
      }
      return [...current, next];
    });
    setSelectedId(next.id);
  };

  const updateSelected = (updates: Partial<StoreBlock>, recordHistory = true) => {
    if (saving || retryRequired || resource.loading) return;
    if (!selectedId) return;
    if (recordHistory) checkpoint();
    setBlocks((current) => current.map((block) => block.id === selectedId ? { ...block, ...updates } : block));
  };

  const deleteSelected = () => {
    if (saving || retryRequired || resource.loading) return;
    if (!selectedId) return;
    checkpoint();
    setBlocks((current) => current.filter((block) => block.id !== selectedId));
    setSelectedId(null);
  };

  const duplicateSelected = () => {
    if (saving || retryRequired || resource.loading) return;
    if (!selected) return;
    checkpoint();
    const copyBlock = { ...selected, clientId: undefined, id: `${selected.type}-${crypto.randomUUID()}`, name: `${selected.name} copy` };
    setBlocks((current) => [...current.slice(0, selectedIndex + 1), copyBlock, ...current.slice(selectedIndex + 1)]);
    setSelectedId(copyBlock.id);
  };

  const moveSelected = (direction: -1 | 1) => {
    if (saving || retryRequired || resource.loading) return;
    if (selectedIndex < 0) return;
    const nextIndex = selectedIndex + direction;
    if (nextIndex < 0 || nextIndex >= blocks.length) return;
    checkpoint();
    const nextBlocks = [...blocks];
    [nextBlocks[selectedIndex], nextBlocks[nextIndex]] = [nextBlocks[nextIndex], nextBlocks[selectedIndex]];
    setBlocks(nextBlocks);
  };

  const saveDraft = async () => {
    if (saving || resource.loading || resource.error) return;
    setSaving(true); setSaved(false); setSaveError("");
    try {
      if (!pendingSave.current) {
        const allPages = { ...pageBlocks, [currentPage]: blocks };
        const types: Record<BlockType, string> = { hero: "hero", products: "products", text: "about", features: "testimonials", payment: "contact", footer: "footer", image: "gallery", button: "cta", columns: "about" };
        const payload = {
          revision: editRevision.current ?? resource.data.revision,
          blocks: Object.entries(allPages).flatMap(([page, entries]) => entries.map(block => {
            const existing = resource.data.blocks.find(item => item.id === block.id);
            return {
              ...(existing ? { id: existing.id } : {}),
              clientId: block.clientId || block.id,
              type: existing?.type || types[block.type],
              config: { ...existing?.config, title: block.title, body: block.body, buttonLabel: block.buttonLabel, _builderType: block.type, _builderPage: page, _builderName: block.name },
              styles: { ...existing?.styles, width: block.width, layout: block.layout, widthPercent: block.widthPercent, background: block.background },
              animation: { ...existing?.animation, type: block.animation },
              is_visible: existing?.is_visible ?? true,
            };
          })),
          pageMetadata: { ...resource.data.pageMetadata, pages, activePage: currentPage },
        };
        pendingSave.current = { key: `builder-save-${crypto.randomUUID()}`, body: JSON.stringify(payload) };
        try { sessionStorage.setItem(draftStorageKey, JSON.stringify(pendingSave.current)); } catch { /* In-memory retry remains safe. */ }
      }
      const operation = pendingSave.current;
      const result = await api<DraftSaveResult>("/blocks/draft", { method: "PUT", headers: { "Idempotency-Key": operation.key }, body: operation.body });
      // Replays can return a newer canonical draft: always adopt the returned revision.
      resource.setData(result.draft);
      pendingSave.current = null; setRetryRequired(false);
      try { sessionStorage.removeItem(draftStorageKey); } catch { /* Storage can be unavailable. */ }
      setDirty(false);
      try { sessionStorage.removeItem(recoveryKey); } catch { /* Storage may be unavailable. */ }
      setSaved(true);
      if (result.draft.revision !== result.savedRevision) setSaveError("Your earlier save succeeded. A newer server draft has been loaded; review it before editing.");
    } catch (error) {
      const rejected = error instanceof ApiError && [400, 413, 422].includes(error.status);
      if (rejected) {
        pendingSave.current = null;
        try { sessionStorage.removeItem(draftStorageKey); } catch { /* Same-tab operation was cleared. */ }
      }
      setRetryRequired(!rejected);
      setSaveError(error instanceof ApiError && ["draft_revision_conflict", "idempotency_key_conflict"].includes(error.code || "")
        ? "This draft conflicts with another save. Your local edits are retained. Download your edits before loading the server draft."
        : rejected ? `${error.message} Your edits are retained. Correct them and save again.` : `${errorMessage(error, "Unable to save your store.")} Retry confirms the same saved request; your edits are retained.`);
    } finally { setSaving(false); }
  };

  const discardPendingAndReload = async () => {
    if (saving || !window.confirm("Discard local edits and load the server draft? Download your local edits first if you need to keep them.")) return;
    // Keep local work and the retry key if loading fails.
    const loaded = await resource.reload();
    if (!loaded) return;
    pendingSave.current = null; setRetryRequired(false); setSaveError(""); setDirty(false); setSaved(false);
    try { sessionStorage.removeItem(recoveryKey); } catch { /* Storage may be blocked. */ }
    try { sessionStorage.removeItem(draftStorageKey); } catch { /* Storage can be unavailable. */ }
  };
  const exportLocalDraft = () => {
    const body = pendingSave.current?.body || JSON.stringify({ ...pageBlocks, [currentPage]: blocks });
    const url = URL.createObjectURL(new Blob([body], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "shopkit-unsaved-draft.json"; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const addPage = () => {
    if (saving || retryRequired || resource.loading) return;
    setPageBlocks((current) => ({ ...current, [currentPage]: blocks }));
    checkpoint();
    let number = 1;
    while (pages.includes(`Page ${number}`)) number++;
    const pageName = `Page ${number}`;
    setPages((current) => [...current, pageName]);
    setPageBlocks((current) => ({ ...current, [pageName]: [] }));
    setCurrentPage(pageName);
    setBlocks([]);
    setSelectedId(null);
  };

  const switchPage = (page: string) => {
    if (saving || retryRequired || resource.loading) return;
    setPageBlocks((current) => ({ ...current, [currentPage]: blocks }));
    setBlocks((pageBlocks[page] ?? []).map((block) => ({ ...block, layout: block.layout ?? "stack" })));
    setCurrentPage(page);
    setSelectedId(null);
  };

  const dropAt = (index: number) => {
    if (saving || retryRequired || resource.loading) return;
    if (draggedType) {
      checkpoint();
      const next = createBlock(draggedType);
      setBlocks((current) => [...current.slice(0, index), next, ...current.slice(index)]);
      setSelectedId(next.id);
    } else if (draggedId) {
      checkpoint();
      setBlocks((current) => {
        const from = current.findIndex((block) => block.id === draggedId);
        if (from < 0) return current;
        const next = [...current];
        const [moved] = next.splice(from, 1);
        const target = from < index ? index - 1 : index;
        next.splice(target, 0, moved);
        return next;
      });
    }
    setDraggedType(null);
    setDraggedId(null);
  };

  const resizeSelected = (event: React.PointerEvent<HTMLSpanElement>) => {
    if (!selectedId || saving || retryRequired) return;
    event.preventDefault();
    checkpoint();
    const startX = event.clientX;
    const startWidth = selected?.widthPercent ?? (selected?.width === "full" ? 100 : selected?.width === "wide" ? 82 : 54);
    const canvas = event.currentTarget.closest(".store-canvas");
    if (!canvas) return;
    const canvasWidth = canvas.getBoundingClientRect().width;
    const move = (moveEvent: PointerEvent) => {
      const nextWidth = Math.min(100, Math.max(35, startWidth + ((moveEvent.clientX - startX) / canvasWidth) * 100));
      updateSelected({ widthPercent: Math.round(nextWidth) }, false);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  };

  const visibleLibrary = useMemo(() => activeTab === "blocks" ? blockLibrary : blocks.map((block) => ({
    type: block.type,
    label: block.name,
    description: "Added to your page",
    icon: blockLibrary.find((item) => item.type === block.type)?.icon ?? LayoutTemplate,
    tone: blockLibrary.find((item) => item.type === block.type)?.tone ?? "slate",
  })), [activeTab, blocks]);

  const blockGroups = useMemo(() => {
    const groups: { layout: BlockLayout; blocks: StoreBlock[]; startIndex: number }[] = [];
    blocks.forEach((block, index) => {
      const layout = block.layout ?? "stack";
      const previous = groups[groups.length - 1];
      if (previous?.layout === layout) previous.blocks.push(block);
      else groups.push({ layout, blocks: [block], startIndex: index });
    });
    return groups;
  }, [blocks]);

  const handleCanvasDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dropAt(blocks.length);
  };

  return (
    <main className="store-builder"><StoreResourceStatus error={saveError || resource.error} loading={resource.loading} retry={() => { if (pendingSave.current) void saveDraft(); else void resource.reload(); }} />{(retryRequired || dirty) && <p className="auth-error"><button type="button" className="auth-text-button" onClick={exportLocalDraft}>Download local edits</button>{" · "}<button type="button" className="auth-text-button" onClick={() => void discardPendingAndReload()}>Load server draft (discard local edits)</button></p>}
      <header className="builder-header">
        <div className="builder-title">
          <div className="builder-back"><ArrowLeft size={15} /></div>
          <div><span className="dashboard-eyebrow"><i /> Store editor</span><h1>Build your storefront <span>✦</span></h1></div>
        </div>
        <div className="builder-actions">
          <span className="draft-status"><i /> {saving ? "Saving…" : saved ? "Saved" : "Store draft"}</span>
          <button type="button" className="builder-icon-button" onClick={() => setIsPreview((value) => !value)}><Eye size={16} /> {isPreview ? "Edit" : "Preview"}</button>
          <button type="button" className="builder-save" disabled={saving || resource.loading} onClick={() => void saveDraft()}>{saved ? <Check size={15} /> : <Save size={15} />} {saving ? "Saving…" : retryRequired ? "Retry save" : saved ? "Saved" : "Save draft"}</button>
          <button type="button" className="builder-more" aria-label="More options"><MoreHorizontal size={18} /></button>
        </div>
      </header>

      <div className="builder-toolbar">
      <div className="toolbar-breadcrumb"><span>{session?.tenant?.name || "Your store"}</span><ChevronDown size={14} /><b>/</b><strong>{currentPage}</strong><ChevronDown size={14} /><button type="button" className="page-add-button" onClick={addPage}><Plus size={12} /> New page</button></div>
        <div className="builder-devices"><span className="layout-help">Set layout per block in the inspector</span><button className={device === "desktop" ? "active" : ""} onClick={() => setDevice("desktop")} aria-label="Desktop view"><PanelTop size={15} /></button><button className={device === "mobile" ? "active" : ""} onClick={() => setDevice("mobile")} aria-label="Mobile view"><Smartphone size={15} /></button></div>
        <div className="toolbar-history"><button aria-label="Undo" onClick={undo} disabled={saving || retryRequired || !past.length}><Undo2 size={15} /></button><button aria-label="Redo" onClick={redo} disabled={saving || retryRequired || !future.length}><Redo2 size={15} /></button><span /></div>
      </div>

      <div className="builder-workspace">
        <aside className="builder-library">
          <div className="library-heading"><div><p className="muted-title">Add to page</p><h2>Elements</h2></div><button aria-label="Close library"><X size={15} /></button></div>
          <div className="library-tabs"><button className={activeTab === "blocks" ? "active" : ""} onClick={() => setActiveTab("blocks")}>Blocks</button><button className={activeTab === "layers" ? "active" : ""} onClick={() => setActiveTab("layers")}>Layers {blocks.length > 0 && <em>{blocks.length}</em>}</button></div>
          {activeTab === "blocks" && <div className="library-hint"><MousePointer2 size={14} /><span>Drag an element onto the canvas or click to add it.</span></div>}
          <div className="library-list">
            {visibleLibrary.map((item, index) => {
              const Icon = item.icon;
              return <button type="button" className="library-item" key={`${item.type}-${index}`} draggable={activeTab === "blocks"} onDragStart={() => setDraggedType(item.type)} onClick={() => activeTab === "blocks" && addBlock(item.type)}><span className={`library-item-icon ${item.tone}`}><Icon size={17} /></span><span><strong>{item.label}</strong><small>{item.description}</small></span>{activeTab === "blocks" && <Plus size={14} />}</button>;
            })}
          </div>
          {activeTab === "blocks" && <div className="library-tip"><Sparkles size={15} /><span><b>Tip:</b> You can customize every element after adding it.</span></div>}
        </aside>

        <section className="builder-canvas-area">
          <div className="canvas-meta"><span><span className="canvas-live-dot" /> Editing <b>Home page</b></span><span>Save to update your storefront</span></div>
          <div className={`store-canvas ${device === "mobile" ? "mobile" : ""} ${isPreview ? "preview-mode" : ""}`} onDragOver={(event) => event.preventDefault()} onDrop={handleCanvasDrop}>
            <div className="canvas-sitebar"><strong>northstar<span>.</span></strong><div><span>Shop</span><span>Our story</span><span>Journal</span><b><ShoppingBag size={15} /> <i>0</i></b></div></div>
            {blocks.length === 0 ? <div className="canvas-empty"><div className="empty-illustration"><Plus size={22} /><div /><div /><div /></div><h2>Start with a blank canvas</h2><p>Drag any element from the left panel<br />or choose one to start designing.</p><button type="button" onClick={() => addBlock("hero")}><Plus size={15} /> Add your first section</button></div> : <div className="canvas-blocks"><div className="canvas-drop-zone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); dropAt(0); }}>Drop here to place at the top</div>{blockGroups.map((group) => <div className={`canvas-layout-group layout-${group.layout}`} key={`${group.layout}-${group.startIndex}`}>{group.blocks.map((block, groupIndex) => { const index = group.startIndex + groupIndex; return <div key={block.id} className="canvas-block-slot"><div className={`canvas-block-wrap ${block.width} ${selectedId === block.id ? "selected" : ""}`} style={block.widthPercent ? { width: `${block.widthPercent}%` } : undefined} draggable={!isPreview} onDragStart={() => setDraggedId(block.id)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); dropAt(index + 1); }} onClick={() => !isPreview && setSelectedId(block.id)}><div className={`canvas-block block-${block.type} ${block.background ?? ""} animation-${block.animation}`}>{blockPreview(block)}{selectedId === block.id && !isPreview && <span className="resize-handle" onPointerDown={resizeSelected} title="Drag to resize" />}</div>{selectedId === block.id && !isPreview && <div className="block-selection-label"><GripVertical size={12} /> {block.name}<span>{block.widthPercent ?? (block.width === "full" ? 100 : block.width === "wide" ? 82 : 54)}%</span></div>}</div>{group.layout === "stack" && <div className="canvas-drop-zone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); dropAt(index + 1); }}>Drop here to place below</div>}</div>; })}</div>)}</div>}
          </div>
          <div className="canvas-footer"><span><ArrowLeft size={13} /> Scroll to explore your page <ArrowRight size={13} /></span><span>{blocks.length} {blocks.length === 1 ? "section" : "sections"}</span></div>
        </section>

        <aside className="builder-inspector">
          <div className="pages-panel"><div><p className="muted-title">Your pages</p><strong>{pages.length} {pages.length === 1 ? "page" : "pages"}</strong></div><button type="button" onClick={addPage}><Plus size={14} /> Add page</button><div className="page-list">{pages.map((page) => <button type="button" key={page} className={page === currentPage ? "active" : ""} onClick={() => switchPage(page)}><span>{page}</span><ChevronRight size={13} /></button>)}</div></div>
          {selected && !isPreview ? <><div className="inspector-heading"><div><p className="muted-title">Selected element</p><h2>{selected.name}</h2></div><button onClick={() => setSelectedId(null)} aria-label="Close inspector"><X size={15} /></button></div><div className="inspector-actions"><button onClick={duplicateSelected}><Copy size={14} /> Duplicate</button><button onClick={deleteSelected}><Trash2 size={14} /> Delete</button></div><div className="inspector-scroll"><label className="field-label">Element name<input value={selected.name} onChange={(event) => updateSelected({ name: event.target.value })} /></label>{(selected.title !== undefined) && <label className="field-label">Heading<input value={selected.title} onChange={(event) => updateSelected({ title: event.target.value })} /></label>}{(selected.body !== undefined) && <label className="field-label">Description<textarea value={selected.body} rows={3} onChange={(event) => updateSelected({ body: event.target.value })} /></label>}{(selected.buttonLabel !== undefined) && <label className="field-label">Button label<input value={selected.buttonLabel} onChange={(event) => updateSelected({ buttonLabel: event.target.value })} /></label>}<div className="inspector-section"><div className="inspector-section-title"><span><Palette size={14} /> Appearance</span><ChevronDown size={14} /></div>          <div className="width-options"><span>Width</span><div><button className={selected.width === "full" ? "active" : ""} onClick={() => updateSelected({ width: "full" })}>Full</button><button className={selected.width === "wide" ? "active" : ""} onClick={() => updateSelected({ width: "wide" })}>Wide</button><button className={selected.width === "half" ? "active" : ""} onClick={() => updateSelected({ width: "half" })}>Half</button></div></div><div className="layout-options"><span>Layout for this block</span><div><button className={selected.layout === "stack" ? "active" : ""} onClick={() => updateSelected({ layout: "stack" })}>Stack</button><button className={selected.layout === "grid" ? "active" : ""} onClick={() => updateSelected({ layout: "grid" })}>Grid</button><button className={selected.layout === "flex" ? "active" : ""} onClick={() => updateSelected({ layout: "flex" })}>Flex</button></div></div>          <div className="color-options"><span>Background</span><div><button className="color-swatch lavender" onClick={() => updateSelected({ background: "lavender" })} aria-label="Lavender background" /><button className="color-swatch sand" onClick={() => updateSelected({ background: "sand" })} aria-label="Sand background" /><button className="color-swatch ink" onClick={() => updateSelected({ background: "ink" })} aria-label="Dark background" /><button className="color-swatch white" onClick={() => updateSelected({ background: "white" })} aria-label="White background" /></div></div><div className="animation-options"><span>Entrance animation</span><div><button className={selected.animation === "none" ? "active" : ""} onClick={() => updateSelected({ animation: "none" })}>None</button><button className={selected.animation === "fade" ? "active" : ""} onClick={() => updateSelected({ animation: "fade" })}>Fade</button><button className={selected.animation === "rise" ? "active" : ""} onClick={() => updateSelected({ animation: "rise" })}>Rise</button><button className={selected.animation === "float" ? "active" : ""} onClick={() => updateSelected({ animation: "float" })}>Float</button></div></div></div><div className="inspector-section"><div className="inspector-section-title"><span><ArrowDown size={14} /> Position</span><ChevronDown size={14} /></div><div className="position-controls"><button onClick={() => moveSelected(-1)} disabled={selectedIndex <= 0}><ArrowLeft size={14} /> Move up</button><button onClick={() => moveSelected(1)} disabled={selectedIndex >= blocks.length - 1}><ArrowRight size={14} /> Move down</button></div></div></div></> : <div className="inspector-empty"><div className="inspector-empty-icon"><MousePointer2 size={18} /></div><h2>Select an element</h2><p>Click a section on the canvas to edit its content, style, and size.</p><div className="inspector-shortcuts"><span><kbd>⌘</kbd><b>+</b><kbd>D</kbd> Duplicate</span><span><kbd>⌫</kbd> Delete element</span></div></div>}
        </aside>
      </div>
    </main>
  );
}
