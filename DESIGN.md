---
name: Obuchator Native
description: "Нативный учебный пульт внутри Obsidian: измеримый сигнал ведёт к источнику и одному следующему действию."
colors:
  canvas-black: "#0a0a0b"
  working-surface: "#101012"
  raised-surface: "#16161a"
  structural-border: "#25252a"
  quiet-line: "#1d1d21"
  primary-ink: "#eeeeec"
  muted-ink: "#8b8b94"
  action-orange: "#ff5a1f"
  action-orange-soft: "rgb(255 90 31 / 10%)"
  success-green: "#4ee08a"
  danger-coral: "#ff6570"
  focus-peach: "#ff8b61"
typography:
  display:
    fontFamily: "Obuchator Geist, Arial, Helvetica, sans-serif"
    fontSize: "clamp(1.9rem, 5cqi, 3.2rem)"
    fontWeight: 700
    lineHeight: 0.98
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Obuchator Geist, Arial, Helvetica, sans-serif"
    fontSize: "clamp(1.65rem, 4cqi, 2.35rem)"
    fontWeight: 650
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  body:
    fontFamily: "Obuchator Geist, Arial, Helvetica, sans-serif"
    fontSize: "0.82rem"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "normal"
  label:
    fontFamily: "Obuchator Geist, Arial, Helvetica, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "normal"
  data:
    fontFamily: "Obuchator Geist Mono, monospace"
    fontSize: "clamp(1.4rem, 3.8cqi, 2rem)"
    fontWeight: 650
    lineHeight: 1
    letterSpacing: "-0.03em"
rounded:
  square: "0px"
  control: "6px"
  pill: "999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "14px"
  lg: "20px"
  xl: "28px"
components:
  button-primary:
    backgroundColor: "{colors.action-orange}"
    textColor: "{colors.canvas-black}"
    rounded: "{rounded.square}"
    padding: "0 14px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.raised-surface}"
    textColor: "{colors.primary-ink}"
    rounded: "{rounded.square}"
    padding: "0 14px"
    height: "44px"
  panel:
    backgroundColor: "{colors.working-surface}"
    textColor: "{colors.primary-ink}"
    rounded: "{rounded.square}"
    padding: "20px"
  field:
    backgroundColor: "{colors.canvas-black}"
    textColor: "{colors.primary-ink}"
    rounded: "{rounded.control}"
    padding: "12px"
    height: "44px"
---

# Design System: Obuchator Native

## Overview

**Creative North Star: "Учебный пульт"**

Нативный `ItemView` продолжает существующую систему Obuchator внутри Obsidian: почти чёрный рабочий холст, точная однопиксельная структура и редкий оранжевый акцент. Интерфейс не имитирует отдельный сайт и не использует iframe или удалённые UI-ресурсы.

Порядок чтения устойчив: измеримое учебное состояние → источник или причина → одно следующее действие. Первый экран сразу показывает бренд, состояние локального ядра, компактную навигацию, очередь и главное действие.

**Key Characteristics:**

- Нативная оболочка Obsidian с собственным изолированным визуальным миром.
- Плоские поверхности без градиентов и постоянных теней.
- Локально встроенные Geist и Geist Mono без сетевой загрузки.
- Последовательность экранов: обзор → vault → тест → повторение → ассистент → прогресс.
- Явные loading, empty, disabled, error, feedback и offline-состояния.
- Сервер подтверждает scoring и изменение учебного состояния.

## Colors

Почти чёрные нейтрали создают рабочую глубину, а цвет сохраняет функциональную редкость.

### Primary

- **Action Orange:** главное действие, активная навигация, выбранный ответ и прогресс.
- **Action Orange Soft:** подложка выбранного или объясняющего состояния.

### Tertiary

- **Success Green:** подтверждённый успех и подключённое локальное ядро.
- **Danger Coral:** ошибка, неверный ответ и опасное действие; смысл всегда продублирован текстом или иконкой.

### Neutral

- **Canvas Black:** общий фон `ItemView`.
- **Working Surface:** топбар, навигация, панели и рабочие области.
- **Raised Surface:** hover, выбранные строки и поля выбора.
- **Structural Border / Quiet Line:** внешняя структура и внутренние делители.
- **Primary Ink / Muted Ink:** основной текст и контекстные метаданные.

**The Sparse Orange Rule.** Оранжевый отмечает текущее действие или фокус, но не украшает экран.

## Typography

**Display Font:** Obuchator Geist (локально встроенный variable font)
**Body Font:** Obuchator Geist
**Label/Mono Font:** Obuchator Geist Mono

Крупные заголовки плотные и короткие; основной текст остаётся спокойным и читаемым. Моноширинное начертание используется для процентов, счётчиков, размеров и сравнимых метрик с табличными цифрами.

Контекстные подписи пишутся обычным регистром. Не превращать источник, статус, извлекаемость или «учебный день» в uppercase eyebrow.

## Layout

Оболочка состоит из трёх строк: бренд и состояние локального ядра, горизонтальная навигация, прокручиваемый контент. Рабочая область ограничена шириной 1160px и использует плотный ритм 8–28px.

Dashboard ведёт от текущей очереди к одному primary-действию, затем к метрикам и следующим шагам. Vault использует master-detail, quiz и review — сфокусированную центральную рабочую панель, chat — единый поток диалога, progress — метрики, рекомендацию с источником и карту понятий.

Контейнерные пороги: 820px переводит двухколоночные области в один поток; 560px скрывает подписи навигации, складывает заголовки и делает основные действия полноширинными. Все интерактивные контролы имеют высоту не менее 44px, ответы и строки — 54–58px.

**The Evidence-to-Action Rule.** Сигнал всегда появляется раньше объяснения, а объяснение — раньше действия.

## Elevation & Depth

Система плоская: градиенты и постоянные тени отсутствуют. Иерархию создают три близких уровня фона, однопиксельные границы, внутренние линии и выбранное состояние.

**The Structural Depth Rule.** Сначала тональный слой и граница; тень не заменяет структуру.

## Shapes

Панели, навигация, списки и primary/secondary/quiet-кнопки имеют прямые углы. Небольшое скругление применяется только к полям и вариантам ответа; полное — к точкам состояния, скроллбару и индикатору загрузки.

## Components

### Native Shell & Navigation

Топбар всегда показывает знак «О», название, подпись «Учебный пульт» и текстовое состояние локального ядра. Горизонтальная навигация следует продуктовому сюжету; активный пункт отмечен тонкой оранжевой линией. Все правила изолированы под `.obuchator-native-root`, а более специфичные scoped-селекторы нейтрализуют стили кнопок Obsidian.

### Buttons

Primary — сплошной оранжевый прямоугольник; secondary — поднятая нейтральная поверхность с границей; quiet — прозрачное действие; danger — коралловая семантическая пара. Disabled остаётся читаемым, но снижает непрозрачность. `focus-visible` получает двухпиксельную персиковую обводку.

### Panels, Metrics & Lists

Панели — единые плоские рабочие области. Метрики собираются в непрерывную сетку с внутренними делителями. Списки разделяются линиями, а не вложенными карточками; hover меняет только тон поверхности.

### Inputs & Assessment Controls

Поля используют фон холста, структурную границу и оранжевый focus. Варианты ответа занимают всю строку; выбор подтверждается границей, мягкой подложкой и индексом. Незавершённые matching/ordering и пустой ввод блокируют отправку. Правильность приходит от сервера, после ошибки обязателен короткий разбор перед продолжением.

### Markdown & States

Весь Markdown заметок, вопросов, объяснений и ответов ассистента проходит через Obsidian `MarkdownRenderer`. Loading, empty, offline, error, disabled и success/error feedback имеют отдельную структуру, текст и доступную иконку; интерфейс не оставляет пустых провалов.

## Do's and Don'ts

### Do:

- **Do** сохранять scoped-селекторы внутри `.obuchator-native-root` и явно переопределять конфликтующие стили Obsidian.
- **Do** показывать сигнал, происхождение и одно следующее действие в таком порядке.
- **Do** считать сервер авторитетом для scoring, рейтинга и записи учебного состояния.
- **Do** сохранять текстовые подписи для цвета, статуса, ошибки и доступности.
- **Do** использовать Obsidian `MarkdownRenderer` для любого Markdown-контента.
- **Do** сохранять touch-target не меньше 44px и `prefers-reduced-motion`.

### Don't:

- **Don't** добавлять iframe, удалённые UI-ресурсы или сетевые шрифты.
- **Don't** использовать градиенты, постоянные тени и декоративный оранжевый шум.
- **Don't** превращать контекстные метаданные в uppercase eyebrow.
- **Don't** вычислять правильность ответа или изменение mastery только на клиенте.
- **Don't** кодировать состояние одним цветом или скрывать empty/error/offline-состояния.
- **Don't** дробить непрерывный учебный поток на карточки без отдельной смысловой границы.
