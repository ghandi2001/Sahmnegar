# Scientific report guide | راهنمای گزارش پژوهشی

**Research question.** Do either vanilla RNN or LSTM reduce one-session closing price forecast errors relative to persistence, and does that advantage survive changes in volatility?

1. **Data source and preparation.** Record symbol selection, source rights, acquisition timestamp, snapshot identifier, currency, exchange schedule, requested and observed dates, missing sessions, duplicate handling, excluded windows and price adjustment convention.
2. **Feature engineering.** Define the information cutoff, indicator formulas, warm-up, gap handling and training-only scaling. Document the Close-only control and the feature ablations.
3. **Architectures.** Specify the recurrence, hidden and cell states, dropout placement, tensor shapes, output head, parameter counts and baseline.
4. **Experimental design.** List lookbacks, training budgets, hyperparameters, seeds, early stopping criterion, device and split dates. Identify which choices were made before seeing holdout data.
5. **Comparative results.** Attach actual experiment IDs, error tables by stock, sample counts, observed and predicted paths, residuals, learning curves and performance relative to persistence. Report the strict USD threshold and normalized error together. Distinguish validation from final test.
6. **Sensitivity analysis.** Compare folds and volatility groups, repeat selected runs across seeds and discuss uncertainty. Use common target dates where appropriate. Identify sparse groups.
7. **Limitations.** Address historical revisions, survivorship, irregular sessions, small samples, model-selection bias and structural breaks. Price accuracy alone establishes no trading profitability.
8. **Potential improvements.** Prioritize follow-up tests supported by the observed errors. Consider point-in-time data, a broader equity universe, uncertainty intervals and additional benchmarks.

Use **گزارش عملکرد** to download each completed run's Persian Markdown evidence and JSON records. Never substitute unit-test fixtures for research results. A forecast is an uncertain educational estimate.
