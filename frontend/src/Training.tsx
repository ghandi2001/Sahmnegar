import { useState, type ComponentProps } from "react";
import { Scores } from "./Evaluation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Play, Square, Download } from "lucide-react";
import {
  api,
  fmt,
  Panel,
  Plot,
  Pick,
  Notice,
  modes,
  runName,
  status,
  useData,
  type Cost,
  type Run,
  type Config,
  type Point,
} from "./shared";

const defaults: Config = {
  model: "RNN",
  length: 30,
  hidden: 64,
  layers: 1,
  lr: 0.001,
  batch: 32,
  epochs: 50,
  patience: 8,
  dropout: 0,
  seed: 42,
  loss: "MSE",
  optimizer: "Adam",
  mode: "validation",
  columns: ["Close"],
};
const options = [
  ["model", "انتخاب مدل", ["RNN", "LSTM"]],
  ["mode", "روش ارزیابی", modes],
  ["length", "طول توالی", [7, 14, 30, 60]],
  ["hidden", "اندازه لایه پنهان", [16, 32, 64, 128]],
  ["layers", "تعداد لایه‌های بازگشتی", [1, 2, 3]],
  ["batch", "اندازه دسته", [16, 32, 64, 128]],
  ["optimizer", "بهینه‌ساز", ["Adam", "AdamW", "SGD"]],
  ["loss", "تابع خطا", ["MSE", "MAE", "Huber"]],
] as const;
const numeric = [
  ["epochs", "تعداد دوره‌های آموزش", 1, 200, 1],
  ["lr", "نرخ یادگیری", 0.000001, 0.1, 0.000001],
  ["dropout", "نرخ حذف تصادفی", 0, 0.7, 0.01],
  ["patience", "صبر توقف زودهنگام", 1, 50, 1],
  ["seed", "بذر تصادفی", 0, 4294967295, 1],
] as const;

export function Training({
  columns,
  dataset,
  runs,
  active,
  refresh,
}: {
  columns: string[];
  dataset: string;
  runs: Run[];
  active?: Run;
  refresh: () => void;
}) {
  const [form, change] = useState(defaults),
    [budget, set] = useState<Cost>(),
    [error, fail] = useState(""),
    [pending, busy] = useState(false),
    [selected, select] = useState("");
  const [resume, resuming] = useState<Run>();
  const config = resume?.config || { ...form, columns, dataset };
  const [baseline, preview] = useState<{
    scores: ComponentProps<typeof Scores>["data"];
    start: string;
    end: string;
    config: string;
  }>();
  const run = runs.find((r) => r.id === selected) || runs[0];
  async function action(which: string) {
    busy(true);
    fail("");
    try {
      if (which === "baseline") {
        const score = await api<NonNullable<typeof baseline>>(
          "baseline",
          config,
        );
        preview({ ...score, config: JSON.stringify(config) });
      }
      if (which === "estimate") set(await api<Cost>("estimate", config));
      if (which === "start") {
        const result = await api<Run>("runs", {
          config,
          confirm_training: true,
          resume_id: resume?.id,
        });
        select(result.id);
        set(undefined);
        resuming(undefined);
        refresh();
      }
      if (which === "stop" && active) {
        await api("runs/" + active.id + "/stop", {});
        refresh();
      }
    } catch (e) {
      fail((e as Error).message);
      set(undefined);
      resuming(undefined);
    } finally {
      busy(false);
    }
  }
  return (
    <>
      <Panel
        title="تنظیمات آموزش"
        action={<Badge variant="secondary">{fmt(columns.length)} ویژگی</Badge>}
      >
        <p>
          {form.model === "LSTM"
            ? "حافظه سلولی LSTM با دروازه‌های ورودی، فراموشی و خروجی تنظیم می‌شود."
            : "شبکه بازگشتی ساده با تابع tanh در هر گام حالت پنهان را به‌روز می‌کند."}{" "}
          ورودی‌ها از بخش مهندسی ویژگی‌ها انتخاب می‌شوند.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            action("estimate");
          }}
        >
          <div className="fields training">
            {options.map(([key, label, choices]) => (
              <div key={key}>
                <Label>{label}</Label>
                <Pick
                  label={label}
                  value={String(form[key])}
                  options={
                    key === "mode"
                      ? modes
                      : Array.from(
                          choices as readonly (number | string)[],
                          String,
                        )
                  }
                  onChange={(v) =>
                    change({
                      ...form,
                      [key]: typeof defaults[key] === "number" ? Number(v) : v,
                    })
                  }
                />
              </div>
            ))}
            {numeric.map(([key, label, min, max, step]) => (
              <div key={key}>
                <Label htmlFor={key}>{label}</Label>
                <Input
                  id={key}
                  type="number"
                  dir="ltr"
                  min={min}
                  max={max}
                  step={step}
                  required
                  value={Number.isNaN(form[key]) ? "" : form[key]}
                  onChange={(e) =>
                    change({ ...form, [key]: e.target.valueAsNumber })
                  }
                />
              </div>
            ))}
          </div>
          <p className="my-4">
            تقسیم زمانی ۷۰٪ آموزش، ۱۵٪ اعتبارسنجی و ۱۵٪ آزمون است. برای تنظیم
            مدل از اعتبارسنجی یا سه دوره پیش‌رونده استفاده کنید. آزمون نهایی را
            پس از تثبیت تنظیمات اجرا کنید.
          </p>
          <div className="row">
            <Button type="submit" disabled={pending || !!active}>
              <Play />
              شروع آموزش
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => action("baseline")}
            >
              محاسبه مدل مبنا
            </Button>
            {active && (
              <Button
                type="button"
                variant="outline"
                disabled={pending || active.status === "stopping"}
                onClick={() => action("stop")}
              >
                <Square />
                توقف آموزش • {active.config.model}
              </Button>
            )}
            <small>ابتدا برآورد منابع نمایش داده می‌شود.</small>
          </div>
        </form>
        {baseline?.config === JSON.stringify(config) && (
          <>
            <p>
              پیش‌بینی با آخرین قیمت پایانی، بدون آموزش • {baseline?.start} —{" "}
              {baseline?.end}
            </p>
            <Scores data={baseline!.scores} />
          </>
        )}
        <Notice text={error} />
      </Panel>
      <Dialog
        open={!!budget}
        onOpenChange={(v) => {
          if (!v && !pending) {
            set(undefined);
            resuming(undefined);
          }
        }}
      >
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>
              تأیید اجرای {config.model}{" "}
              {resume && "• ادامه از آخرین دوره کامل"}
            </DialogTitle>
            <DialogDescription>
              این اجرا از یک رشته پردازنده مرکزی استفاده می‌کند. زمان دقیق بدون
              اندازه‌گیری روی دستگاه مشخص نیست.
            </DialogDescription>
          </DialogHeader>
          {budget && (
            <>
              <p>
                تعداد پارامترها {fmt(budget.parameters)} • حداکثر{" "}
                {fmt(budget.steps)} به‌روزرسانی در {fmt(budget.folds)} دوره
                ارزیابی
              </p>
              <p>
                حجم وزن‌ها {fmt(budget.weights_bytes / 1024)} کیلوبایت و
                ورودی‌ها حدود {fmt(budget.input_bytes / 1048576)} مگابایت است.
                حافظه اجرای پایتون، گرادیان‌ها و بهینه‌ساز به این میزان اضافه
                می‌شود. در هر دوره بهترین و آخرین مدل ذخیره می‌شود.
              </p>
              {budget.periods.map((p, i) => (
                <div key={i}>
                  <small>
                    نمونه‌های آموزش {fmt(p.train[2])} • اعتبارسنجی{" "}
                    {fmt(p.valid[2])} • ارزیابی {fmt(p.score[2])}
                  </small>
                  <p dir="ltr">
                    {p.score[0]} — {p.score[1]}
                  </p>
                </div>
              ))}
              <Button disabled={pending} onClick={() => action("start")}>
                تأیید و اجرای آموزش
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
      {run && (
        <Panel
          title="وضعیت آموزش"
          action={
            <Pick
              label="آزمایش"
              value={run.id}
              options={Object.fromEntries(runs.map((r) => [r.id, runName(r)]))}
              onChange={select}
            />
          }
        >
          <div className="row">
            <Badge>{status[run.status]}</Badge>
            <small>
              دوره {fmt(run.epoch || 0)} از {fmt(run.config.epochs)} • بخش{" "}
              {fmt(run.fold || 1)} از {fmt(run.estimate.folds)}
            </small>
          </div>
          <Progress
            value={
              run.status === "completed"
                ? 100
                : (100 *
                    ((run.fold || 1) -
                      1 +
                      (run.epoch || 0) / run.config.epochs)) /
                  run.estimate.folds
            }
          />
          {!active && run.status === "stopped" && (
            <Button
              variant="outline"
              onClick={() => {
                resuming(run);
                set(run.estimate);
              }}
            >
              ادامه آموزش با تنظیمات قبلی
            </Button>
          )}
          <p>
            تنظیمات آزمایش • طول توالی {fmt(run.config.length)} •{" "}
            {fmt(run.config.layers)} لایه • {fmt(run.config.hidden)} واحد • نرخ
            یادگیری {fmt(run.config.lr, 6)} • بذر {fmt(run.config.seed)} •{" "}
            {run.config.optimizer}
          </p>
          <small dir="ltr">{run.config.columns.join(" · ")}</small>
          <Notice text={run.error} />
          <RunCharts key={run.id} run={run} />
        </Panel>
      )}
    </>
  );
}
function RunCharts({ run }: { run: Run }) {
  const [index, pick] = useState("1");
  const { data, error } = useData<{
    logs: { history: Point[]; best_epoch: number }[];
  }>(run.status === "completed" ? "runs/" + run.id : "");
  const log = data?.logs[+index - 1] || run;
  return (
    <>
      <Notice text={error} />
      {log.history && (
        <>
          <div className="row">
            <h3>نتایج آموزش</h3>
            {data && (
              <>
                <Pick
                  label="بخش"
                  value={index}
                  options={data.logs.map((_, i) => String(i + 1))}
                  onChange={pick}
                />
                <Button variant="outline" asChild>
                  <a href={"/api/runs/" + run.id + "/model/" + index}>
                    <Download />
                    ذخیره مدل
                  </a>
                </Button>
              </>
            )}
          </div>
          <p>
            خطای {run.config.loss} در مقیاس استاندارد • بهترین دوره بر اساس MAE
            دلاری {fmt(log.best_epoch)}. افزایش خطای اعتبارسنجی هم‌زمان با کاهش
            خطای آموزش می‌تواند نشانه بیش‌برازش باشد.
          </p>
          <Plot
            data={log.history}
            series={{ train: "آموزش", valid: "اعتبارسنجی" }}
            best={log.best_epoch}
            x="epoch"
          />
        </>
      )}
    </>
  );
}
