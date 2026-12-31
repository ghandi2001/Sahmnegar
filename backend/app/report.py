"""Generate reports solely from persisted experiment records."""

from .experiment import metrics


def markdown(run, result):
    cfg, ds, rows = result["config"], result["dataset"], result["rows"]
    labels = {"train": "آموزش", "valid": "اعتبارسنجی", "score": "ارزیابی"}

    def bounds(period):
        return " • ".join(
            f"{labels[key]} {start} تا {end} ({count} نمونه)"
            for key, (start, end, count) in period.items()
        )

    lines = [
        f"# سهم‌نگار | {ds['symbol']} · {cfg['model']} · {cfg['mode']}",
        f"شناسه آزمایش `{run['id']}` • {run['created']}",
        "## منبع و آماده‌سازی داده",
        f"{ds['source']} · USD · {ds['start']} — {ds['end']} · {ds['calendar']} · {ds['basis']}",
        f"شناسه داده `{ds['id']}` • اثر انگشت `{ds['fingerprint']}`",
        (
            f"از {ds['quality']['sessions']} جلسه، {ds['quality']['valid']} رکورد معتبر بود. "
            "فاصله‌های معاملاتی پر نشدند. معیارها پس از بازگردانی مقیاس به دلار محاسبه شدند."
        ),
        "## مهندسی ویژگی‌ها",
        ", ".join(cfg["columns"]),
        "ویژگی‌ها تا زمان بسته شدن بازار در دسترس بودند. استانداردسازی هر بخش فقط روی نمونه‌های آموزش برازش شد.",
        "## معماری و ابرپارامترها",
        f"شبکه یک‌طرفه {cfg['model']} با خروجی خطی از آخرین حالت پنهان و {run['estimate']['parameters']} پارامتر.",
        *[f"- {k} = {v}" for k, v in cfg.items() if k not in ("dataset", "columns")],
        "## روش ارزیابی",
        (
            "هدف هر پنجره قیمت پایانی جلسه بعد است. مدل مبنا آخرین قیمت معلوم را تکرار می‌کند. "
            "بهترین دوره بر اساس کمترین MAE اعتبارسنجی انتخاب شد."
        ),
        *[
            f"بخش {log['fold']} • بهترین دوره {log['best_epoch']} • تاریخ‌های آموزش، اعتبارسنجی و ارزیابی به همراه تعداد نمونه‌ها "
            + bounds(run["estimate"]["periods"][i])
            for i, log in enumerate(result["logs"])
        ],
        "## نتایج مقایسه و حساسیت به نوسان",
        f"{rows[0]['date']} — {rows[-1]['date']}",
        "صدک‌های ۲۵ و ۷۵ نوسان ۲۰ جلسه‌ای در داده آموزش هر بخش، مرز گروه‌های نوسان هستند.",
    ]
    table = [
        "|گروه|مدل|تعداد|MAE $|RMSE $|NRMSE %|دقت جهت %|بهبود RMSE %|RMSE < $5|",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    groups = {"کل دوره": rows}
    if cfg["mode"] == "walk":
        for fold in sorted({r["fold"] for r in rows}):
            groups[f"بخش {fold}"] = [r for r in rows if r["fold"] == fold]
    for key, label in (
        ("low", "کم"),
        ("mid", "متوسط"),
        ("high", "زیاد"),
        ("unknown", "نامشخص"),
    ):
        groups[f"نوسان {label}"] = [r for r in rows if r["regime"] == key]
    for regime, subset in groups.items():
        if not subset:
            continue
        for baseline in (True, False):
            m = metrics(subset, baseline)
            name = "مدل مبنا" if baseline else cfg["model"]
            skill = "—" if m["skill"] is None else f"{m['skill']:.3f}"
            table.append(
                f"|{regime}|{name}|{m['n']}|{m['mae']:.4f}|{m['rmse']:.4f}|"
                f"{m['nrmse']:.3f}|{m['direction']:.3f}|{skill}|{'بله' if m['under5'] else 'خیر'}|"
            )
    lines.extend(
        [
            "\n".join(table),
            "## محدودیت‌ها و بهبود",
            (
                "معیار جهت شامل حالت بدون تغییر است. ارزش نسبی خطای پنج دلاری به قیمت سهم بستگی دارد. "
                "بازنگری تاریخی قیمت و تغییر شرایط بازار می‌تواند نتایج را تحت تأثیر قرار دهد. "
                "بررسی نمادها و بذرهای بیشتر و مقایسه با ارزیابی پیش‌رونده پیشنهاد می‌شود."
            ),
            "این گزارش آموزشی است و توصیه سرمایه‌گذاری محسوب نمی‌شود.",
        ]
    )
    return "\n\n".join(lines)
