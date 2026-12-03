# DesignDoc: Funscript Editor

## Abstract/Summary

音声や動画を視聴しながら funscript ファイルをリアルタイムで作成できる編集画面。作成したデータはグラフ上で視覚的に編集可能。キーボード入力による直感的な作成と、マウス操作による精密な編集の両方をサポートする。

## Goals

- メディア再生中のリアルタイムな funscript 作成
- 視覚的なグラフ編集による精密な調整
- 自動補正による快適な入力体験
- localStorage による編集データの永続化
- 標準形式でのエクスポート機能
- SE なし音源との差分による SE の発生タイミング・強度・周波数成分の可視化

## Proposed Design

### 1. メディア再生中の編集（リアルタイム作成モード）

メディア再生中は、キーボード入力でFunscriptActionをリアルタイムに作成する。視聴しながら直感的に動きを記録できる。

#### 1.1 入力方法

**J/Kキーによるリアルタイム作成:**

- **Jキー（下降）**: 押下時に`pos: 100`を記録、解放時に`pos: 0`を記録
- **Kキー（上昇）**: 押下時に`pos: 0`を記録、解放時に`pos: 100`を記録

```mermaid
graph TB
    subgraph "リアルタイム作成のフック依存関係"
        A[useRealtimeEdit]
        B[useJobState]
        C[useKeyboardInput]
        D[useActions]

        A -->|Job状態を監視| B
        B -->|入力状態を監視| C
        A -->|addAction<br/>deleteLastAddedAction| D

        C -.->|isPlaying| PlaybackContext
        A -.->|currentTime| PlaybackContext
        D -.->|ActionsContext| ActionsProvider
    end

    style A fill:#e1f5ff
    style B fill:#fff4e1
    style C fill:#ffe1e1
    style D fill:#e1ffe1
```

##### **実装アーキテクチャ: 3層のHookシステム**

```text
useKeyboardInput → useJobState → useRealtimeEdit
     ↓                ↓              ↓
  入力状態          Job状態      Funscript作成
```

**1. useKeyboardInput**: キーボードの物理的な入力状態を管理

- 状態: `none` | `j-pressed` | `k-pressed` | `j-and-k-j-first` | `j-and-k-k-first`
- `e.repeat` を無視して純粋な押下/解放イベントのみを処理
- useState で状態管理（React の再レンダリングを適切にトリガー）

**2. useJobState**: 入力状態を Job（作業）状態にマッピング

- 状態: `none` | `100-0` | `0-100` | `0-0` | `100-100`
- 各状態は開始タイムスタンプ（startedAt）を保持
- 前回の状態（prev）も追跡して状態遷移を判定

**3. useRealtimeEdit**: Job状態の遷移に基づいて FunscriptAction を記録

- 状態遷移時に適切な pos 値（0 or 100）を記録
- 200ms 以内の重複アクション防止機能
- 同時押しからの片方解放時の特殊処理（deleteLastAction）

##### **J キー（下降）**

- **J down**: `{at: currentTime, pos: 100}` を記録（下降開始）
- **J up**: `{at: currentTime, pos: 0}` を記録（下降終了）
- Job状態: `100-0`（100から0に向かっている）

##### **K キー（上昇）**

- **K down**: `{at: currentTime, pos: 0}` を記録（上昇開始）
- **K up**: `{at: currentTime, pos: 100}` を記録（上昇終了）
- Job状態: `0-100`（0から100に向かっている）

#### 1.2 自動補正機能

##### **補正ルール1: 重複アクション防止（200ms閾値）**

同じ pos 値のアクションが 200ms 以内に連続して記録されそうになった場合、2つ目をスキップする。

**実装詳細:**

- `useRealtimeEdit` 内で `prevAddedAction` を状態管理
- `addAction` 実行前に `prevAddedAction.pos === action.pos && action.at - prevAddedAction.at < 200` をチェック
- 条件に該当する場合は早期リターンでスキップ

**効果:**

- currentTime の高頻度更新（~60fps via requestAnimationFrame）による重複記録を防止
- 状態遷移が複数回トリガーされても同じタイムスタンプ付近では1回だけ記録

##### **補正ルール2: 同時押しからの片方解放処理**

両方のキーが押されている状態から片方だけを離した場合の特殊処理。

###### ケース1: J, K 同時押し → J を離す

- Job状態遷移: `0-0` → `0-100`
- 通常なら `pos: 0` を記録するが、直前の `pos: 0` と重複
- 処理: **直前のアクションを削除**（`deleteLastAction()`）

###### ケース2: J, K 同時押し → K を離す

- Job状態遷移: `100-100` → `100-0`
- 通常なら `pos: 100` を記録するが、直前の `pos: 100` と重複
- 処理: **直前のアクションを削除**（`deleteLastAction()`）

**実装:**

```typescript
switch (jobState.type) {
  case '100-0':
    if (jobState.prev === '0-0') {
      deleteLastAction()
      return
    }
    // ...
  case '0-100':
    if (jobState.prev === '100-100') {
      deleteLastAction()
      return
    }
    // ...
}
```

##### **補正ルール3: none状態での重複実行防止**

キーを離した後の `none` 状態で、currentTime の更新による useEffect 再実行で重複記録されるのを防ぐ。

**実装:**

- `noneProcessed` フラグを useState で管理
- `none` 状態でアクション記録後に `setNoneProcessed(true)`
- 次に他の状態（`100-0`, `0-100`, `0-0`, `100-100`）へ遷移した時に `setNoneProcessed(false)` でリセット

**動作:**

1. キー離す → `none` 状態 → アクション記録 → `noneProcessed = true`
2. currentTime 更新 → `none` のまま → `noneProcessed === true` のためスキップ
3. 次のキー押下 → 他の状態へ遷移 → `noneProcessed = false` でリセット

### 2. メディア停止中の編集（グラフ編集モード）

メディア停止中は、グラフ上で作成済みのFunscriptActionを視覚的に編集する。マウスとキーボードで精密な調整が可能。

#### 2.1 グラフ表示

線グラフで FunscriptAction の連続データを可視化。

- **Y軸**: `pos` 値（100 = グラフの底部、0 = グラフの天井部）
- **X軸**: `at` 値（時間・ミリ秒）
- 各 FunscriptAction を点として表示し、線で結ぶ

```mermaid
graph TB
    subgraph "グラフ編集のフック依存関係"
        A[FunscriptGraph]
        B[useEdit]
        C[useGUIEdit]
        D[useGUIEditInputHandle]
        E[useGUIEditKeyboardHandle]

        A -->|統合Hook| B
        B -->|Canvas操作・統合| C
        C -->|マウス操作| D
        C -->|キーボード/ホイール| E

        B -.->|file, isPlaying<br/>currentTime| PlaybackContext
        B -.->|actions, undo, redo<br/>updateSelectedFromBase| ActionsContext
        B -.->|selectedIndices<br/>setSelected, etc| SelectContext
        E -.->|isPlaying, undo, redo<br/>deleteActions| Contexts
    end

    style A fill:#e1f5ff
    style B fill:#fff4e1
    style C fill:#ffe1e1
    style D fill:#e1ffe1
    style E fill:#f0e1ff
```

#### 2.2 選択操作

- **クリック**: 単一選択（1つの点を選択）
- **Shift + クリック**: 範囲選択（最後に選択した点から、クリックした点までの範囲）
- **Alt/Option + クリック**: 追加選択（既存の選択を維持したまま点を追加）

#### 2.3 編集操作

##### **上下移動**

- **ホイールスクロール** / **J/Kキー**: 選択中の点のpos値を上下に移動
- 移動量: 通常5単位、Alt/Option押下時は1単位
- pos値は0-100の範囲にクランプ

##### **拡大/縮小**

- **Alt/Option + ホイールスクロール**: pos: 50を基準に選択点を拡大/縮小
- 拡大縮小率: 1.1倍 または 0.9倍
- 50より上の点はより上へ、下の点はより下へ（拡大時）

##### **削除**

- **Delete / Backspace**: 選択中の点をすべて削除
- 削除後、選択状態は自動的にクリア

##### **Undo/Redo**

- **Ctrl+Z / Cmd+Z**: 元に戻す
- **Ctrl+Y / Cmd+Shift+Z**: やり直し
- 履歴スタックで全ての編集操作を管理

##### **一時編集バッファ（tmpActions）**

停止中の編集操作では、履歴の肥大化を防ぐため、一時編集バッファ（tmpActions）を使用。

**動作:**

1. 編集開始時（マウスドラッグ、J/K押下、ホイールスクロール開始）に、現在のactionsをtmpActionsにコピー
2. 編集中はtmpActionsに対して変更を適用（視覚的には即座に反映）
3. 編集終了後300ms間、新しい編集操作がなければ、tmpActionsを正式にコミット
4. コミット時に履歴スタックに1エントリのみ追加

**効果:**

- ドラッグ中のmousemove、連続したJ/Kキー入力、連続したホイールスクロールでも履歴は1つだけ
- 視覚的なフィードバックは即座に得られる（effectiveActionsパターン）
- Undo/Redoの使い勝手が向上

**実装詳細:**

- `useGUIEdit` 内で `isEditing`, `tmpActions`, `baseActions`, `baseIndices` を状態管理
- `tmpActionsRef` で最新の値をrefで保持（コミット時の正確性のため）
- `wrappedUpdateSelectedFromBase` が全ての編集操作を傍受してtmpActionsを更新
- `scheduleCommit` でタイマー管理（300ms遅延）
- `effectiveActions = isEditing ? tmpActions : actions` で表示切り替え

### 3. データ構造

#### 3.1 FunscriptAction

```typescript
// src/lib/funscript の FunscriptAction を使用
interface FunscriptAction {
  at: number;  // タイムスタンプ（ミリ秒）
  pos: number; // ポジション（0-100）
}

// 配列として時系列順に保持
FunscriptAction[]
```

### 4. データ永続化（localStorage）

#### 4.1 保存キーの生成

音声/動画ファイルごとに一意のキーでlocalStorageに保存。

```typescript
// /lib/utils/fileId の generateFileId 関数を使用
const storageKey = `edit-${generateFileId(file)}`;
```

#### 4.2 自動保存・読み込み

**useLocalStoragePersistence Hook が処理:**

- **ファイル読み込み時**: localStorageから該当ファイルのデータを自動読み込み
- **アクション変更時**: 自動的にlocalStorageへ保存
- **保存データ構造**:

  ```typescript
  {
    actions: FunscriptAction[],
    lastModified: number,
  }
  ```

**実装:**

- usePlaybackからfileを取得
- useActionsからactions, loadActionsを取得
- useEffect でファイル変更を監視 → localStorage読み込み
- useEffect でアクション変更を監視 → localStorage保存

### 5. エクスポート機能

#### 5.1 ファイル名

対応する音声/動画ファイルと同じ名前で `.funscript` 拡張子を付与。

```text
// 例
video.mp4 → video.funscript
audio.mp3 → audio.funscript
```

#### 5.2 エクスポート形式

`src/lib/funscript` の `Funscript` interface に準拠した JSON ファイル。

```typescript
interface Funscript {
  version?: string;
  inverted?: boolean;
  range?: number;
  metadata?: FunscriptMeta;
  actions: FunscriptAction[];
}
```

##### **エクスポート時の処理フロー**

1. localStorage から編集データを取得
2. `Funscript` 形式に整形（必要に応じて metadata を追加）
3. `sanitizeFunscript()` で検証・正規化（ソート、クランプ）
4. `JSON.stringify()` でシリアライズ
5. Blob 作成してダウンロード

### 6. UI レイアウト

#### 6.1 画面構成

```text
┌─────────────────────────────────────┐
│ ファイル選択（メイン音源・funscript） │
├─────────────────────────────────────┤
│ SE なし音源（メイン音源の読み込み後） │
│ - 追加 / 変更 / 解除、解析状態        │
├─────────────────────────────────────┤
│ メディアプレイヤー（動画/音声）       │
│ - 再生/一時停止                      │
│ - シークバー                         │
├─────────────────────────────────────┤
│ グラフエリア（編集）                 │
│ - ☑通常音声 ☑SE（差分解析後のみ）     │
│ - 波形 / スペクトラム、チャンネル設定 │
│ - FunscriptAction の線グラフ         │
│ - Y軸: pos (0-100)                  │
│ - X軸: at (時間)                     │
│ - 選択ハイライト                     │
│ - 現在再生位置の表示                 │
├─────────────────────────────────────┤
│ コントロールパネル                   │
│ [エクスポート] [クリア] [設定]       │
│ 選択中: N点 | 合計: M点              │
└─────────────────────────────────────┘
```

#### 6.2 操作ガイド

##### **再生中（作成モード）**

- `J`: 下降 (100→0)
- `K`: 上昇 (0→100)

##### **停止中（編集モード）**

- `クリック`: 単一選択
- `Shift+クリック`: 範囲選択
- `Alt/Option+クリック`: 追加選択
- `スクロール` / `J/K`: 上下移動
- `Alt/Option+スクロール`: 拡大/縮小
- `Delete` / `Backspace`: 削除
- `Ctrl+Z` / `Cmd+Z`: Undo
- `Ctrl+Y` / `Cmd+Shift+Z`: Redo

### 7. 音声の背景表示と SE 差分

グラフの背景にはメイン音源の波形またはスペクトログラムを描く。メイン音源（SE あり）と同じ作品の公式 SE なし音源（参照音源）を追加すると、メイン音源を「通常音声」と「SE」に分けて別色で重ねる。編集時の視覚的な補助であり、再生・時間軸・Funscript の編集仕様は変えない。

#### 7.1 時間軸

再生・波形・スペクトログラムの時刻はすべてメイン音源の PCM（`time = frame / sampleRate`）を基準にする。

- 音声ファイルはデコードした PCM から WAV を作って再生する。MP3 などはブラウザがビットレートから再生位置を推定し、PCM の時刻とずれるため
- 動画ファイルは元ファイルのまま再生する
- 参照音源と差分は解析にだけ使う。再生せず、再生位置の基準にもしない。localStorage の保存キーとエクスポートのファイル名もメイン音源を基準にする

#### 7.2 自動時間軸補正と SE 差分

参照音源の読み込み時に、メイン音源を基準とする区間別固定 Offset を自動検出する。Offset 0・固定 Offset・段階的な変化を同じ `AudioAlignment` モデルで扱い、同期が確認できていない範囲を Offset 0 と仮定しない。

```text
参照 PCM のデコード → レート統一 → 粗い局所相関 → 精密化
→ 安定区間の抽出 → 境界の再検証 → 補間と減算 → Peaks
```

`AlignmentSegment` は整数の `[mainStartFrame, mainEndFrame)` と小数を許す `offsetFrames`、相関・支持測定数・推定値の全幅を保持する。区間は時系列順で重複せず、参照上の対応位置も逆行させない。正の Offset は参照を遅らせる。

```text
referenceFrame = mainFrame - offsetFrames
normal[mainFrame] = sinc(reference, referenceFrame)
se[mainFrame] = main[mainFrame] - normal[mainFrame]
```

**検出と信頼性**

- メイン音源のレートで参照音源をデコードする。レートが異なる PCM を直接渡した場合は既存の `resamplePcm` で統一する
- 粗い解析では約4 kHzへ整数間引きする前に Blackman 窓 FIR を適用する。遮断周波数は出力 Nyquist の80%、半幅は間引き係数の8倍
- 3秒窓を5秒間隔と終端に配置し、各窓で必ず ±10秒全域を FFT で探索する。直前の Offset の近傍だけに限定しない
- 左+i右を使った複素相関の実部で、左右の内積を加算する。単純なステレオ平均による逆相成分の消失を避ける。モノラルは `PcmAudio` と同じく左右同一
- 各チャンネルの平均を除いた正規化相互相関（NCC）を用いる。有効 RMS が 1e-4 未満、NCC が 0.65 未満、有力な別候補との差が 0.08 未満、探索範囲端の候補を除外する。同一ピークの ±20ms は別候補に数えない
- 元レートで候補の周辺（最低 ±2.5ms）を整数単位で再探索する。整数探索は100ms窓、小数精密化は300ms窓の補間後 NCC を黄金分割探索で精密化し、ピークの放物線近似によるバイアスを避ける。整数から0.02サンプル未満なら整数に揃える
- 支持測定は NCC 0.8 以上、同一 Offset の許容差は0.4サンプル、最低2測定。単発の別 Offset は区間確定の根拠にしない。推定値の全幅が0.7サンプルを超える区間は採用しない
- 同じ Offset の支持の間が15秒以内なら同一区間候補にする。それ以上の欠測も30秒以内なら欠測全体の NCC 0.8 以上を確認して結合する。SE が優勢な短い窓だけを理由に安定区間を細分化しない
- 4測定にわたる持続的な小さい変動を Drift の証拠として除外する。連続変形・タイムストレッチは行わない。推定の分解能以下の Drift の不存在まで保証しない

**境界と比較不能範囲**

信頼できた区間の外側だけを250ms窓で検証する。自身の NCC 0.8 以上に加え、隣接区間の Offset 候補との差が0.08以上ある範囲を採用する。無音等で確認できなければそこで止め、異なる Offset の間を補間しない。表示時刻は確認できた範囲の端であり、編集点そのものの正確な時刻を表さない。

参照の範囲外と sinc フィルター端（参照端・区間端の16サンプル）も除いた `comparableRanges` を差分生成時に確定する。比較不能範囲は `normal = main`、`se = 0`。両方の出力はメイン PCM と同じレート・長さを持ち、元 PCM を変更しない。ゲイン補正・独立正規化・クランプは適用しない。

**小数補間と実行負荷**

33タップの Blackman 窓付き sinc を使用する。整数シフトと小数部を分離し、係数は区間ごとに事前計算して和を1へ正規化する。左右に同じ係数を使い、フィルター遅延を加えない。整数 Offset は直接参照する。

解析・差分 PCM・Peaks は読み込み時に一度だけ作る。`runChunkedTask` の8ms予算に合わせ、FIR、FFT の各段、候補評価、補間ループの内部でも yield する。PCM 全体の Worker 転送・複製は行わない。粗い PCM と FFT の作業領域だけを使い、各窓の全スペクトルを保持しない。レート統一・粗い検出・精密化・境界・差分・Peaks の wall time を `timings` に保持する。実測と制約は [時間軸補正の検証報告](AudioAlignmentValidation.md) を参照。

責務は `alignmentCorrelation`（間引き・FFT NCC）、`alignmentRefinement`（元レートの小数推定）、`alignmentSegments`（支持の集約・Drift 判定）、`alignmentDetection`（検出パイプラインと境界）、`fractionalDelay`（補間）、`seDifference`（比較可能範囲と減算）に分ける。

#### 7.3 参照音源の状態管理

`SeReferenceProvider` は `PlaybackProvider` からメイン PCM を読むだけで、再生管理には関与しない。

```text
none → decoding → aligning → analyzing → ready
             └───────────────failed────────┘
（変更・解除・メイン音源変更で中断）
```

- 参照の変更・解除・メイン変更で `requestId` を更新する。File の同一性と組み合わせ、同じ File を選び直した場合も古い結果と進捗を破棄する
- Effect の cleanup は `AbortController` でチャンク解析を中断する。キャンセル不能なブラウザのデコード後も中断状態を確認し、結果を捨てる
- 解析中は粗い検出・精密化・境界の窓数を表示し、差分と Peaks の段階では「SE 差分を解析中」と表示する。根拠のない進捗率は表示しない
- `alignment.status` は complete / partial / failed。有音の未確定範囲が残れば partial、採用区間がなければ failed。failed の結果を描画に渡さず、通常グラフへ戻す
- 通常表示は状態と主要区間数だけにし、時刻・ms Offset・比較不能範囲・相関・支持測定数・小数フレームを `<details>` にまとめる
- 参照の操作は編集・選択・Undo/Redo をリセットしない。解析に失敗しても再生・編集を継続できる
- 表示切替・シーク・再生では再検出しない。補正情報は永続化しない

#### 7.4 描画レイヤー

背景に描く音声は次のいずれかに解決する（`resolveBackgroundLayers`）。表示設定は波形とスペクトログラムで共有し、スペクトログラムのチャンネル設定は両レイヤーに適用する。

| 状態 | 描画内容 |
| --- | --- |
| 参照音源なし・解析未完了 | 従来どおりメイン音源 |
| 通常音声 ON・SE ON | 通常音声に SE を重ねる |
| 通常音声 ON・SE OFF | 通常音声のみ |
| 通常音声 OFF・SE ON | SE のみ |
| 通常音声 OFF・SE OFF | 音声の背景なし（Funscript のみ） |

##### **波形**

- 通常音声は従来の青（再生済み）・グレー（未再生）、SE はオレンジ（再生済み: 濃いオレンジ、未再生: 明るいオレンジ）
- 両レイヤーは同じ基準線・時間軸に重ね、振幅を積み上げない。振幅スケールはメイン音源の各チャンネルの最大振幅で共通にする
- 重なる部分は SE を上にして source-over 合成する（SE の不透明度: 再生済み 0.85、未再生 0.75。通常音声は 0.5）
- SE のピーク振幅が 0.01（-40 dBFS）未満の箇所は描かない

##### **スペクトログラム**

- 通常音声と SE は同じ時間・周波数グリッドと強度スケール（-85〜-5 dB）で計算する。2 本の実信号を 1 回の複素 FFT の実部・虚部に詰めて同時に計算し、FFT の回数を参照音源なしのときと同じにする
- 通常音声は寒色系、SE はオレンジ〜黄色の暖色系で描く
- SE の不透明度は SE 自体の強度だけで決める。-70 dB で 0、-40 dB で最大 0.9 になり、その上に通常音声の色が透ける。通常音声の強さに左右されないので、通常音声が強い箇所でも SE の発生が同じように見える
- 参照音源がないときは従来の配色をそのまま使う

##### **表示閾値の根拠**

合成音源（通常音声 + 既知の SE）と SE なし版を別々に MP3 エンコードし、SE のない区間の差分残差を測った。

| ビットレート | 波形ピークの最大 | スペクトログラム行パワーの最大 |
| --- | --- | --- |
| 128 kbps | -27 dBFS | -49 dB |
| 192 kbps | -33 dBFS | -56 dB |
| 320 kbps | -41 dBFS | -64 dB |

残差は SE の前後（MP3 のフレーム・ビットリザーバの範囲）に集中し、それ以外では 0 だった。閾値は 320 kbps の残差を隠し、小さな SE を残す値にした。低ビットレートでは SE 周辺に淡い残差が残る。

#### 7.5 描画キャッシュ

- スペクトログラムの Canvas スクロール再利用は、描画レイヤー・チャンネル設定・ズーム・サイズが前回と同じときだけ行う。描画レイヤーは音源・表示設定が変わるたびに別オブジェクトになるため、これらの変更で全再描画になる
- 非表示のレイヤーは FFT も描画もしない
- SE は Peaks の集約バケット全体、または各 FFT 窓全体が一つの比較可能区間に入る場合だけ描画する。隣接した異なる Offset の境界もまたがない。比較不能範囲を0にした際の切り替えを SE として誤表示しない
- FFT の作業領域・行と bin の対応はサンプルレートごとに 1 度だけ作る。ImageData の再利用、LUT、ズーム時のデバウンスは従来どおり

### 8. 技術実装詳細

#### 8.1 使用技術

- **グラフ描画**: Canvas API（パフォーマンス重視）
- **メディアプレイヤー**: HTML5 `<video>`/`<audio>` element
- **キーボードイベント**: Window level `keydown`/`keyup` listeners
- **ファイル操作**: File API, Blob
- **高頻度タイムスタンプ更新**: `requestAnimationFrame` で ~60fps
- **状態管理**: React Context API + useReducer（モジュラー構造）
- **型安全性**: TypeScript strict mode

#### 8.2 状態管理アーキテクチャ

モジュラーなReact Context + useReducerパターンで、関心の分離を実現。各機能領域ごとに独立したContextを持つ。

##### **全体アーキテクチャ図**

```mermaid
graph TB
    subgraph "Page Layer"
        Page[EditPage]
    end

    subgraph "Component Layer"
        FileSelector
        MediaPlayer
        FunscriptGraph
        Controls
    end

    subgraph "Hook Layer"
        useEdit
        useRealtimeEdit
        useEditorGraphHandler
        useLocalStoragePersistence
    end

    subgraph "Context Layer (Providers)"
        PlaybackProvider
        ActionsProvider
        SelectProvider
    end

    subgraph "Base Hooks"
        usePlayback
        useActions
        useSelect
    end

    Page --> FileSelector
    Page --> MediaPlayer
    Page --> FunscriptGraph
    Page --> Controls
    Page --> useRealtimeEdit
    Page --> useEditorGraphHandler
    Page --> useLocalStoragePersistence

    FileSelector --> usePlayback
    MediaPlayer --> usePlayback
    FunscriptGraph --> useEdit
    Controls --> usePlayback
    Controls --> useActions
    Controls --> useSelect

    useEdit --> usePlayback
    useEdit --> useActions
    useEdit --> useSelect

    useRealtimeEdit --> useActions
    useEditorGraphHandler --> usePlayback
    useEditorGraphHandler --> useActions
    useEditorGraphHandler --> useSelect
    useLocalStoragePersistence --> usePlayback
    useLocalStoragePersistence --> useActions

    usePlayback -.-> PlaybackProvider
    useActions -.-> ActionsProvider
    useSelect -.-> SelectProvider

    PlaybackProvider --> ActionsProvider
    ActionsProvider --> SelectProvider

    style Page fill:#e1f5ff
    style useEdit fill:#fff4e1
    style PlaybackProvider fill:#ffe1e1
    style ActionsProvider fill:#e1ffe1
    style SelectProvider fill:#f0e1ff
```

##### **Context構造（3層のProvider）:**

```typescript
// layout.tsx でのネスト構造
<PlaybackProvider>          // メディア再生とファイル管理
  <SeReferenceProvider>     // SE なし音源と差分解析（7 章）
    <ActionsProvider>       // Funscriptアクション配列と履歴
      <SelectProvider>      // 選択状態管理
        {children}
      </SelectProvider>
    </ActionsProvider>
  </SeReferenceProvider>
</PlaybackProvider>
```

##### **1. PlaybackContext (最外層)**

```typescript
{
  file: File | null,           // 読み込まれたメディアファイル
  isPlaying: boolean,          // 再生状態
  currentTime: number,         // 現在時刻（ミリ秒、~60fps更新）
  loadFile: (file: File) => void,
  setPlaying: (isPlaying: boolean) => void,
  setCurrentTime: (time: number) => void,
}
```

##### **2. ActionsContext (中間層)**

```typescript
{
  actions: FunscriptAction[],  // アクション配列
  history: {
    past: FunscriptAction[][],
    future: FunscriptAction[][],
  },
  loadActions: (actions: FunscriptAction[]) => void,
  addAction: (action: FunscriptAction) => void,
  updateAction: (index: number, action: FunscriptAction) => void,
  deleteActions: (indices: number[]) => void,
  deleteLastAddedAction: () => void,
  clearActions: () => void,
  undo: () => void,
  redo: () => void,
  updateSelectedFromBase: (
    indices: number[],
    baseActions: FunscriptAction[],
    updateFn: (action: FunscriptAction, index: number) => FunscriptAction
  ) => void,
}
```

##### **3. SelectContext (最内層)**

```typescript
{
  selectedIndices: number[],   // 選択中のインデックス配列
  lastSelectedIndex: number | null,
  setSelected: (indices: number[]) => void,
  addSelected: (index: number) => void,
  setRangeSelected: (startIndex: number, endIndex: number) => void,
  clearSelected: () => void,
}
```

##### **統合Hook: useEdit**

複数のContextを統合し、コンポーネントから簡単にアクセスできるようにする。

```mermaid
graph LR
    subgraph "useEdit統合Hook"
        useEdit[useEdit]

        useEdit -->|ファイル・再生状態| usePlayback
        useEdit -->|アクション配列・履歴| useActions
        useEdit -->|選択状態| useSelect
        useEdit -->|Canvas操作| useGUIEdit

        usePlayback -.-> PlaybackContext
        useActions -.-> ActionsContext
        useSelect -.-> SelectContext
    end

    style useEdit fill:#e1f5ff
    style usePlayback fill:#ffe1e1
    style useActions fill:#e1ffe1
    style useSelect fill:#f0e1ff
    style useGUIEdit fill:#fff4e1
```

```typescript
// _hooks/edit/useEdit.ts
export const useEdit = (canvasRef?: React.RefObject<HTMLCanvasElement>) => {
  const playback = usePlayback()
  const actions = useActions(playback.file, savePersistent)
  const select = useSelect()
  const guiEdit = useGUIEdit(canvasRef, { playback, actions, select })

  return {
    // Playback
    file: playback.file,
    isPlaying: playback.isPlaying,
    currentTime: playback.currentTime,
    loadFile: playback.loadFile,
    setPlaying: playback.setPlaying,
    setCurrentTime: playback.setCurrentTime,

    // Actions
    actions: actions.actions,
    history: actions.history,
    addAction: actions.addAction,
    // ... 他のactionsメソッド

    // Select
    selectedIndices: select.selectedIndices,
    // ... 他のselectメソッド

    // GUI Edit handlers (canvasRefが提供された場合)
    onClick: guiEdit?.onClick,
    onMouseDown: guiEdit?.onMouseDown,
    onMouseMove: guiEdit?.onMouseMove,
    onMouseUp: guiEdit?.onMouseUp,
  }
}
```

##### **リアルタイム編集のHook構成:**

```mermaid
graph TB
    subgraph "リアルタイム編集"
        A[useRealtimeEdit<br/>統合・制御層]
        B[useJobState<br/>状態マッピング層]
        C[useKeyboardInput<br/>入力検知層]

        A -->|JobState監視| B
        B -->|InputState監視| C
        C -->|Windowイベント| KeyboardEvents[keydown/keyup]

        A -->|addAction<br/>deleteLastAddedAction| ActionsContext
        A -.->|currentTime| PlaybackContext
        B -.->|currentTime| PlaybackContext
        C -.->|isPlaying| PlaybackContext
    end

    A2[重複防止ロジック<br/>200ms閾値<br/>noneProcessedフラグ]
    A --> A2

    style A fill:#e1f5ff
    style B fill:#fff4e1
    style C fill:#ffe1e1
    style A2 fill:#f0e1ff
```

```typescript
// 3層アーキテクチャ（変更なし）
useKeyboardInput({ isPlaying })
  ↓ InputStateType を返す
useJobState({ isPlaying, currentTime })
  ↓ JobState (type + prev + startedAt) を返す
useRealtimeEdit({ isPlaying, currentTime })
  ↓ useActions の addAction / deleteLastAddedAction を呼ぶ
```

**各Hookの責務:**

1. **useKeyboardInput**
   - キーボードイベントのリスニングと状態管理
   - `e.repeat` の除外
   - useState で InputStateType を管理（React 再レンダリング対応）

2. **useJobState**
   - InputStateType を JobStateType にマッピング
   - 前回の状態（prev）と現在の状態（type）を追跡
   - 状態開始時のタイムスタンプ（startedAt）を記録

3. **useRealtimeEdit**
   - Job状態の遷移に基づいて FunscriptAction を作成
   - 重複防止ロジック（200ms閾値、noneProcessed フラグ）
   - 同時押しからの片方解放時の特殊処理（deleteLastAddedAction）

##### **バックグラウンド処理Hook:**

コンポーネントUIを持たない処理は、専用のHookとして実装し、page.tsxから呼び出す。

```mermaid
graph TB
    subgraph "バックグラウンド処理Hook"
        A[useLocalStoragePersistence]
        B[useRealtimeEdit]

        A -->|file| usePlayback
        A -->|actions, loadActions| useActions
        A -.->|読み書き| localStorage

        B -->|詳細は上記参照| RealtimeHooks[3層アーキテクチャ]
    end

    style A fill:#fff4e1
    style B fill:#ffe1e1
```

##### **1. useLocalStoragePersistence**

- ファイル変更時にlocalStorageから自動読み込み
- アクション変更時に自動保存
- ファイルごとに一意のキーで管理

##### **2. useRealtimeEdit**

- 再生中のキーボード入力でリアルタイムにアクション作成

**注:** 以前は `useEditorGraphHandler` が存在していたが、停止中のキーボード/ホイール編集機能は `useGUIEditKeyboardHandle` に統合され、`useGUIEdit` の中から呼び出されるようになった。これにより、マウス操作とキーボード/ホイール操作で同じtmpActionsバッファを共有し、統一的な編集体験を提供。

##### **GUI編集Hook:**

```mermaid
graph TB
    subgraph "GUI編集のフック構造"
        A[useGUIEdit]
        B[useGUIEditInputHandle]
        C[useGUIEditKeyboardHandle]

        A -->|マウスイベント生成| B
        A -->|キーボード/ホイール| C
        A -->|tmpActions管理| TmpBuffer[一時編集バッファ]

        B -->|座標変換| CoordTransform[画面座標 ↔ データ座標]
        B -->|ドラッグモード管理| DragMode[水平/垂直/スケール等]

        C -->|J/K移動| MoveOps[上下移動]
        C -->|ホイール| WheelOps[移動/スケール]
        C -->|Undo/Redo/Delete| ActionOps[履歴・削除操作]

        A -.->|wrappedUpdateSelectedFromBase| UpdateWrapper[統一編集インターフェース]
        UpdateWrapper -->|scheduleCommit| CommitTimer[300ms遅延コミット]

        A -.->|effectiveActions| Display[isEditing ? tmpActions : actions]
    end

    style A fill:#e1f5ff
    style B fill:#fff4e1
    style C fill:#ffe1e1
    style TmpBuffer fill:#f0e1ff
    style UpdateWrapper fill:#e1ffe1
```

###### **useGUIEdit**

停止中の編集操作（マウス・キーボード・ホイール）を統合管理する中核Hook。

**責務:**

- 一時編集バッファ（tmpActions）の管理
- `wrappedUpdateSelectedFromBase`: 全ての編集操作を傍受し、tmpActionsに適用
- `scheduleCommit`: 編集終了後300ms遅延でコミット
- `effectiveActions`: 表示用のアクション配列を返す（編集中はtmpActions、それ以外はactions）
- `useGUIEditInputHandle` と `useGUIEditKeyboardHandle` の統合

**実装ポイント:**

- `tmpActionsRef`: 最新のtmpActionsをrefで保持（コミット時のクロージャ問題を回避）
- `baseActionsRef`, `baseIndicesRef`: 編集開始時の状態を保持
- `commitTimerRef`: タイマーIDをrefで管理（コールバックの安定性のため）
- `wrappedUpdateSelectedFromBase`: 依存配列は `[isEditing, tmpActions, scheduleCommit]`
  - 初回編集時に `isEditing = true`, `baseActions/baseIndices` を保存
  - 編集中は常に `baseActions[index]` を元に `updateFn` を適用（累積誤差防止）
  - 更新後の `newActions` を `tmpActions` と `tmpActionsRef` に反映

###### **useGUIEditInputHandle**

Canvas上のマウスイベント処理。

**責務:**

- クリック・ドラッグによる選択と編集
- 座標変換（画面座標 ↔ データ座標）
- ドラッグモード管理:
  - 単一選択: `single-horizontal`, `single-vertical`
  - 複数選択: `horizontal`, `vertical`, `scale`, `range-move`, `range-left/right`, `pos-scale-top/bottom`
- ホバーカーソル管理

###### **useGUIEditKeyboardHandle**

キーボードとホイールによる編集操作。

**責務:**

- J/Kキーによる上下移動（通常5単位、Alt押下時1単位）
- ホイールスクロールによる移動・拡大縮小（Alt押下時）
- Undo/Redo（Ctrl+Z / Ctrl+Y）
- Delete/Backspace（削除後に選択状態をクリア）
- Windowレベルのイベントリスナー管理

**統合ポイント:**

- `useGUIEdit` から `wrappedUpdateSelectedFromBase` を受け取る
- マウス操作と同じtmpActionsバッファを共有
- 編集操作はすべて同じ遅延コミット機構を使用

#### 8.3 パフォーマンス最適化

##### **高頻度 currentTime 更新**

HTML5 の `timeupdate` イベントは ~4Hz（250ms間隔）と低頻度なため、`requestAnimationFrame` を使用。

```typescript
// MediaPlayer.tsx 内
useEffect(() => {
  if (!state.isPlaying) return

  const updateTime = () => {
    if (mediaElementRef.current) {
      setCurrentTime(mediaElementRef.current.currentTime * 1000)
    }
    rafIdRef.current = requestAnimationFrame(updateTime)
  }

  rafIdRef.current = requestAnimationFrame(updateTime)

  return () => {
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current)
    }
  }
}, [state.isPlaying])
```

**効果:**

- ~60fps（約16ms間隔）でタイムスタンプを更新
- キー入力時の記録精度が大幅に向上

##### **大量の FunscriptAction 対応**

- Canvas API による効率的な描画
- updateSelectedFromBase による一括更新（個別更新より効率的）
- 表示範囲のみレンダリング（仮想化）- 将来実装

##### **メモリ管理**

- 各Contextの独立性により、不要な再レンダリングを抑制
- localStorage 容量監視
- 履歴スタックのサイズ制限（必要に応じて）

### 9. 拡張可能性

- カスタムショートカットキー設定
- pos値の数値入力での直接編集
- グラフのズーム/パン操作
- 時間軸方向の編集（アクションの時刻移動・拡大縮小）
- 複数ファイル（マルチアクシス）対応
- テンプレートパターンの挿入
- AIアシスト（自動補完、パターン提案）
- コラボレーション機能（複数人での編集）
