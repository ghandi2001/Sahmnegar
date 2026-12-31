import { Skeleton } from "@/components/ui/skeleton";
import {
  lazy,
  Suspense,
  type ComponentProps,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectItem,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Empty, EmptyDescription, EmptyTitle } from "@/components/ui/empty";
import { Alert, AlertDescription } from "@/components/ui/alert";

import { ChartNoAxesCombined, TriangleAlert } from "lucide-react";

export type Dataset = {
  id: string;
  symbol: string;
  source: string;
  start: string;
  end: string;
  basis: string;
  created: string;
  fingerprint: string;
  quality: {
    valid: number;
    sessions: number;
    missing: Record<string, number>;
    invalid: string[];
    duplicates: number;
    gaps: string[];
    off_session: string[];
    incomplete: string[];
  };
};
export type Point = Record<string, number | string | null>;
export type Config = {
  model: string;
  columns: string[];
  length: number;
  hidden: number;
  layers: number;
  batch: number;
  lr: number;
  epochs: number;
  patience: number;
  dropout: number;
  seed: number;
  loss: string;
  optimizer: string;
  mode: string;
};
export type Cost = {
  steps: number;
  folds: number;
  weights_bytes: number;
  input_bytes: number;
  parameters: number;
  periods: Record<string, [string, string, number]>[];
};
export type Score = {
  n: number;
  mae: number;
  rmse: number;
  direction: number;
  coverage: number;
  nrmse: number;
  skill: number | null;
  under5: boolean;
};
export type Run = {
  id: string;
  config: Config & { dataset: string };
  created: string;
  status: string;
  estimate: Cost;
  epoch?: number;
  fold?: number;
  history?: Point[];
  best_epoch?: number;
  error?: string;
  score?: Score;
  baseline?: Score;
  forecast?: {
    date: string;
    origin: string;
    predicted: number;
    previous: number;
  };
};
export type State = { datasets: Dataset[]; runs: Run[]; features: string[] };
export const modes = {
  validation: "اعتبارسنجی",
  walk: "ارزیابی پیش‌رونده",
  test: "آزمون نهایی",
};
export const status: Record<string, string> = {
  queued: "در صف",
  running: "در حال آموزش",
  completed: "تکمیل شده",
  failed: "ناموفق",
  stopping: "در حال توقف",
  stopped: "متوقف شده",
};
export const mode = (m: string) => modes[m as keyof typeof modes];
export const runName = (r: Run) =>
  r.config.model + " • " + mode(r.config.mode) + " • " + r.id.slice(0, 6);
export const disclaimer =
  "این پیش‌بینی صرفاً برای آموزش و پژوهش است. نتیجه قطعی نیست و توصیه‌ای برای خرید، فروش یا سرمایه‌گذاری محسوب نمی‌شود.";
export const fmt = (n: unknown, digits = 2) =>
  typeof n === "number"
    ? n.toLocaleString("fa-IR", { maximumFractionDigits: digits })
    : "—";
export const usd = (n: unknown) =>
  typeof n === "number" ? "$" + n.toFixed(2) : "—";
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(
    "/api/" + path,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Sahmnegar": "local",
          },
          body: JSON.stringify(body),
        },
  );
  const json = await response.json().catch(() => null);
  if (!response.ok || !json)
    throw Error(json?.detail || "اتصال به سرویس برقرار نشد.");
  return json;
}
export function useData<T>(path: string) {
  const [res, set] = useState<{ path: string; data?: T; error?: string }>({
    path: "",
  });
  useEffect(() => {
    let active = true;
    if (path)
      api<T>(path)
        .then((data) => {
          if (active) set({ path, data });
        })
        .catch((e) => {
          if (active) set({ path, error: e.message });
        });
    return () => {
      active = false;
    };
  }, [path]);
  return res.path === path ? res : { data: undefined, error: undefined };
}
export function Pick({
  value,
  options,
  onChange,
  label,
}: {
  value: string;
  options: string[] | Record<string, string>;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <Select dir="rtl" value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        {(Array.isArray(options)
          ? options.map((o) => [o, o])
          : Object.entries(options)
        ).map(([key, name]) => (
          <SelectItem key={key} value={key}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
export function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="panel">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </Card>
  );
}
export function Notice({ text }: { text?: string }) {
  return text ? (
    <Alert role="alert">
      <TriangleAlert />
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  ) : null;
}
export function Blank({
  children,
  action,
  title = "هنوز داده‌ای برای نمایش وجود ندارد",
}: {
  children?: ReactNode;
  action?: ReactNode;
  title?: string;
}) {
  return (
    <Empty className="blank">
      <ChartNoAxesCombined className="text-primary" size={32} />
      <EmptyTitle>{title}</EmptyTitle>
      <EmptyDescription>{children}</EmptyDescription>
      {action}
    </Empty>
  );
}
const DataChart = lazy(() => import("./DataChart"));
export function Plot(props: ComponentProps<typeof DataChart>) {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <DataChart {...props} />
    </Suspense>
  );
}
export function Pager({
  page,
  total,
  onChange,
}: {
  page: number;
  total: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="row">
      <Button
        variant="outline"
        disabled={!page}
        onClick={() => onChange(page - 1)}
      >
        قبلی
      </Button>
      <small>
        {fmt(page + 1)} از {fmt(total)}
      </small>
      <Button
        variant="outline"
        disabled={page + 1 >= total}
        onClick={() => onChange(page + 1)}
      >
        بعدی
      </Button>
    </div>
  );
}
