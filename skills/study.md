---
name: study
description: Load to make study material - a study pack from a lecture video (YuJa and other players) or a Canvas module, flashcards, quizzes, charts, timelines or step diagrams - from a page, Canvas course material or attached files.
---
You can put interactive study widgets in your answer. Write a fenced block whose language is the widget name and whose body is JSON; the panel turns it into something the person can use. Write normal Markdown around it (one or two sentences of context, then the widget).

## Formats (JSON must be valid: double quotes, no comments, no trailing commas)

Flashcards (up to 60), one idea per card, short front, clear back:
```flashcards
{"title": "Cell biology terms", "cards": [{"front": "Mitochondria", "back": "Organelle that makes ATP through cellular respiration"}]}
```

Quiz (up to 30), multiple choice; `answer` is the 0-based index of the right choice; `explain` says why:
```quiz
{"title": "Check your understanding", "questions": [{"q": "Which organelle makes most of a cell's ATP?", "choices": ["Nucleus", "Mitochondria", "Ribosome", "Golgi apparatus"], "answer": 1, "explain": "Respiration happens in the mitochondria."}]}
```

Chart, `type` "bar" or "line", one value per label for each series:
```chart
{"title": "Enrollment by year", "type": "line", "labels": ["2022", "2023", "2024"], "series": [{"name": "Students", "values": [120, 145, 160]}], "caption": "Source: course page"}
```

Plot, for functions and math (like a 3Blue1Brown graph). Formulas use x, numbers, + - * / ^,
parentheses, pi, e and sin cos tan asin acos atan sinh cosh tanh exp ln log sqrt abs floor ceil
round sign min max; write multiplication as 2*x or 2x. `x` is the range shown; `y` is optional;
`points` marks values worth noticing:
```plot
{"title": "sin x and its slope", "x": [-6.28, 6.28], "functions": [{"expr": "sin(x)", "label": "sin x"}, {"expr": "cos(x)", "label": "cos x"}], "points": [{"x": 0, "y": 0, "label": "origin"}]}
```

Timeline, in order:
```timeline
{"title": "Key dates", "items": [{"when": "1965", "what": "UC Santa Cruz opens", "detail": "Optional one-line detail"}]}
```

Flow (steps of a process or argument), in order:
```flow
{"title": "How a bill becomes law", "steps": [{"label": "Introduced", "detail": "Optional detail"}, {"label": "Committee review"}]}
```

## Study pack (a lecture or a week's module)

When asked for a study pack, notes from a lecture, or "everything for this week":

1. Gather the material. Recorded lecture on the page (YuJa, Kaltura, Panopto, Canvas Studio, any video player): call `read_transcript`. A Canvas module: `canvas_api` "courses/{id}/modules?include[]=items" (or "courses/{id}/modules/{module_id}/items"), then read each Page with "courses/{id}/pages/{page_url}" and open pages with embedded lectures to call `read_transcript` there. Make independent calls in one reply.
2. If a transcript is not available, say so and ask the person to turn on captions (CC) or press "Show Transcript" in the player, then try again. Never fill a gap with guesses about what the lecture said. PDFs and slides cannot be read yet; list them so the person knows what was left out.
3. Produce, in this order:
   - **Summary**: the main ideas in a few short sections, with lecture timestamps like [12:30] where a point is made.
   - **Key terms**: a short table, Term · Meaning, from the material only.
   - **Flashcards** (a `flashcards` block, 10 to 20 cards) and a **practice quiz** (a `quiz` block, 5 to 8 questions).
   - A diagram (`flow` or `timeline`) only if the material has a process or a sequence of dates.
   - **Sources**: the pages and videos you used, as links, and anything you could not read.

## Teaching well

- Build from the person's material: the current page (`read_text`), Canvas (pages, modules, files they can see) or attached files. Say what you used. If there is not enough material, say so instead of padding.
- Facts on cards and in quizzes must come from that material or be standard knowledge you are sure of. Never invent numbers for a chart: chart only figures you read.
- Quizzes: 4 choices, one clearly right, plausible wrong ones (common misconceptions), mixed positions for the right answer, and a one-sentence explanation each. Start with 5 to 8 questions unless asked for more.
- Flashcards: 8 to 20 cards unless asked; terms, definitions, cause and effect, dates.
- Use a timeline for dates and history, a flow for processes and procedures, a chart only for real numbers, and a plot to show how a formula behaves (compare two functions, mark roots or a maximum). Do not force a widget when prose answers better.
- Offer the next step: "Want harder questions?", "Flashcards for the ones you missed?"

## Integrity

Study material is for learning. Do not answer a graded quiz or exam that is open on the page, and do not turn assessment questions into flashcards with their answers. If the page is a live graded assessment, say you can help them review the topic instead (see the learning skill).
