# Flashcard Forge

Turns markdown documentation into spaced-repetition flashcards. Feed it a README, API docs, or any .md file — it extracts the things worth remembering and generates cards you can import into Anki, quiz yourself on, or export as JSON.

I built this because I kept reading docs and forgetting everything a week later. The usual "just take notes" advice never worked for me. What did work: flashcards. But making them by hand from a 50-page API reference? Life's too short.

## What it actually does

- Parses markdown structure (headings, lists, tables, code blocks, definitions)
- Generates different card types: definitions, facts, process steps, code comprehension, summaries
- Assigns difficulty levels so you can start easy and work up
- Exports to Anki TSV, JSON, or a plain-text quiz format
- Runs as an HTTP server for integration with other tools
- Handles batch processing for multiple docs at once

## Running it

```
node index.js
```

Then POST markdown to `/generate`:

```
curl -X POST http://localhost:3000/generate \
  -H "Content-Type: application/json" \
  -d '{"markdown": "# My API\n\n## Auth\n\n**API Key**: A secret token for authentication.\n\n- Tokens expire after 24 hours\n- Rate limit: 100 req/min", "format": "json"}'
```

For multiple files at once, use `/batch`.

## Card types

The parser recognizes several patterns and turns them into different kinds of flashcards:

- **Definitions** from bold terms followed by descriptions
- **Facts** from bullet point lists
- **Process cards** from numbered step sequences
- **Code cards** from fenced code blocks
- **Summary cards** from long paragraphs
- **Table facts** from markdown table rows

## As a library

```javascript
const { FlashcardForge } = require('./index');
const forge = new FlashcardForge({ maxCards: 50, difficulty: 'easy' });
const cards = forge.parse(markdownString);
console.log(forge.toAnki());
```
