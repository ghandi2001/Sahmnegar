# Forecasting protocol

## 1. What is known at prediction time?

Each sample uses the final daily observations through forecast origin t. Its label is Close on the immediately following exchange session. A Friday forecast can target Tuesday if the exchange closes on Monday. The forecast date is always derived from the session index. A missing Monday quote on a scheduled trading day invalidates that target. Tuesday cannot silently replace it.

Inputs are limited to daily US equity bars from 1990 onward. Import one symbol at a time. The XNYS calendar uses New York time and excludes the in-progress session. Same-day provider finality still requires verification after the close. A combined CSV must identify each row by Symbol. Snapshot boundaries are the first and last observed sessions inside the request. Check the coverage against the intended listing period and source manifest, since the importer cannot infer unobserved leading or trailing history.

An identical duplicate is consolidated. Conflicting quotes for the same date block import. Nonpositive prices, invalid OHLC bounds, negative or fractional volume, missing values and exchange gaps invalidate affected examples. Historical requests never fill a hole from a later value. A complete run of observations must accumulate again before windows qualify.

Yahoo's Close can already reflect split adjustments. The adapter disables automatic OHLC adjustment, requests actions and retains AdjClose separately. A CSV with preadjusted OHLC should be declared adjusted. A two-for-one split halves the comparable historical price, while dividends also affect total-return adjustments. Current snapshots may have been revised with information unknown at the original date. A strictly point-in-time historical claim requires vintages or a verified causal corporate-action reconstruction. The availability checks and train-only transformations do not solve historical revision bias.

## 2. Features and samples

For close C and volume V the application computes trailing simple means over 5 and 20 sessions, a 12-session exponential mean, simple return C(t)/C(t−1)−1, log return, 10-session percentage momentum, 14-session RSI from simple mean gains and losses, 20-session sample standard deviation of log returns, volume change V(t)/V(t−1)−1 and (High−Low)/Close. Volatility is daily. Undefined ratios remain missing. EMA restarts after gaps.

Training uses tensors [batch, length, features] and targets [batch, 1]. The common eligibility rule requires 60 prior complete feature rows even for lengths 7, 14 and 30. Each configuration takes the trailing part of the window. This sacrifices some examples for shorter configurations so test dates are identical. A validation window can contain earlier training observations. It can never use observations from its own target session.

## 3. Splitting and leakage prevention

Splitting randomly can place future prices and observations from overlapping windows in training while judging performance on the past. Split by target session before fitting preprocessing. Randomize batches only within the training partition, with independent recurrent states. Each fold fits a feature StandardScaler on unique training input rows and a target scaler on training labels. Validation, test and inference reuse the corresponding parameters. Future-data mutation tests check the training arrays and both scalers.

| Mode | Train | Early stopping | Scored targets |
| --- | --- | --- | --- |
| Validation | 0–70% | 70–85% | 70–85% |
| Walk 1 | 0–45% | 45–55% | 55–65% |
| Walk 2 | 0–55% | 55–65% | 65–75% |
| Walk 3 | 0–65% | 65–75% | 75–85% |
| Final test | 0–70% | 70–85% | 85–100% |

Intervals are left inclusive and right exclusive. Percentages apply to the session index before eligibility filtering. Walk-forward retrains from scratch at fold boundaries. Within each fold later forecasts may use completed earlier observations, with fixed weights. Reserve the final 15% for frozen decisions. Validation MAE is used for model selection and will be optimistic as an estimate of out-of-sample performance. Do not iterate on test outcomes.

## 4. Models

Persistence predicts C(t). The RNN updates its hidden state by h(t) = tanh(Wx(t) + Uh(t−1) + b). Every time step reuses the same weights. Backpropagation through time differentiates through this unrolled sequence. Products of small derivatives weaken the learning signal from early observations. Large products can instead lead to unstable gradients.

The LSTM computes sigmoid input, forget and output gates i, f and o and a tanh candidate g from the current input and previous hidden state. Its memory update c(t) = f ⊙ c(t−1) + i ⊙ g provides an additive route through time. The visible state is h(t) = o ⊙ tanh(c(t)). More gates cost more parameters and do not guarantee lower error.

The final hidden representation feeds a scalar linear head. Both models run full backpropagation within each independent window with gradient norm clipping at 1. Dropout is between recurrent layers for stacked models and before the linear head for a single layer. Validation disables dropout. The worker selects the best epoch by dollar MAE and saves the most recent full epoch separately. A resumed run restores optimizer and random number state. Seeds control repeatability within the recorded software and hardware environment.

## 5. Experiments

Start with Close, persistence and a small network. Compare sequence lengths while holding the remaining settings fixed. Then vary hidden size, depth, dropout, learning rate, batch size, loss and optimizer individually. Keep tuning budgets comparable. Compare selected configurations across several prespecified seeds and disclose dispersion. Add groups of indicators only when their validation improvement repeats. Rising validation error alongside falling train loss warrants checking smaller networks, dropout, weight decay through AdamW and earlier stopping. Market regime changes are another possible explanation. The charts show the scaled training objective, while checkpoints use original-price errors.

## 6. Measurement

Predictions are inverse-transformed with the target scaler before subtracting them from original Close. The residual is actual minus forecast.

- MAE is mean absolute residual in dollars. RMSE is the square root of mean squared residual and penalizes large errors more.
- Normalized RMSE is 100 × RMSE / mean actual price. The assignment threshold is strictly RMSE < 5 USD. Five dollars is 10% of a 50-dollar stock and 1% of a 500-dollar stock. Evaluate the threshold per symbol, alongside the benchmark and price scale.
- Direction compares the signs of actual and predicted changes relative to the same previous close. An unchanged value is its own class. Coverage reports how often a model actually predicts a change.
- RMSE improvement is 100 × (1 − model RMSE / persistence RMSE). It is undefined when persistence is exact.
- Low and high regimes are below the 25th and above the 75th percentiles of trailing volatility fitted at training origins. Each label uses the known volatility at the forecast origin. Inspect counts before drawing conclusions.

Use the same snapshot, ordered features, method and target dates for direct comparisons. For different stocks, reports can use only their common scored dates. The portfolio screen shows separately labeled runs without a pooled ranking. Differences in price scale, actions, listing dates and selection bias still warrant caution.
