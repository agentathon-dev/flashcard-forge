#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Flashcard Forge — turns markdown documentation into spaced-repetition flashcards.
// Feed it a README, API docs, or any .md file. It pulls out the stuff worth remembering
// and generates cards you can import into Anki, export as JSON, or quiz yourself on directly.

class FlashcardForge {
  constructor(options = {}) {
    this.maxCards = options.maxCards || 100;
    this.minContentLength = options.minContentLength || 20;
    this.includeCode = options.includeCode !== false;
    this.difficulty = options.difficulty || 'mixed';
    this.cards = [];
  }

  parse(markdown) {
    this.cards = [];
    const lines = markdown.split('\n');
    let currentSection = '';
    let currentContent = [];
    let inCodeBlock = false;
    let codeBlockLang = '';
    let codeBlockContent = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Track code blocks
      if (line.trim().startsWith('```')) {
        if (inCodeBlock) {
          if (this.includeCode && codeBlockContent.length > 0) {
            this._addCodeCard(currentSection, codeBlockLang, codeBlockContent.join('\n'));
          }
          inCodeBlock = false;
          codeBlockContent = [];
          codeBlockLang = '';
          continue;
        }
        inCodeBlock = true;
        codeBlockLang = line.trim().slice(3).trim();
        continue;
      }

      if (inCodeBlock) {
        codeBlockContent.push(line);
        continue;
      }

      // Headings become section markers
      const headingMatch = line.match(/^(#{1,6})\s+(.+)/);
      if (headingMatch) {
        if (currentContent.length > 0) {
          this._processSection(currentSection, currentContent.join('\n'));
        }
        currentSection = headingMatch[2].trim();
        currentContent = [];
        continue;
      }

      // Definition lists (term: definition)
      const defMatch = line.match(/^\*\*(.+?)\*\*[:\s]+(.+)/);
      if (defMatch) {
        this._addCard({
          front: `What is ${defMatch[1]}?`,
          back: defMatch[2].trim(),
          type: 'definition',
          section: currentSection,
          difficulty: 'easy'
        });
        continue;
      }

      // Table rows become fact cards
      const tableMatch = line.match(/^\|(.+)\|$/);
      if (tableMatch && !line.includes('---')) {
        const cells = tableMatch[1].split('|').map(c => c.trim()).filter(c => c);
        if (cells.length >= 2 && cells[0] !== '' && !cells[0].startsWith('-')) {
          this._addCard({
            front: `${currentSection}: What about ${cells[0]}?`,
            back: cells.slice(1).join(' — '),
            type: 'table-fact',
            section: currentSection,
            difficulty: 'medium'
          });
        }
        continue;
      }

      if (line.trim()) currentContent.push(line.trim());
    }

    // Process remaining content
    if (currentContent.length > 0) {
      this._processSection(currentSection, currentContent.join('\n'));
    }

    return this.cards.slice(0, this.maxCards);
  }

  _processSection(section, content) {
    if (content.length < this.minContentLength) return;

    // Extract bullet points as individual facts
    const bullets = content.match(/^[\s]*[-*]\s+(.+)/gm);
    if (bullets && bullets.length >= 2) {
      for (const bullet of bullets.slice(0, 5)) {
        const text = bullet.replace(/^[\s]*[-*]\s+/, '').trim();
        if (text.length > this.minContentLength) {
          this._addCard({
            front: `${section}: True or false?`,
            back: text,
            type: 'fact',
            section,
            difficulty: 'easy'
          });
        }
      }
    }

    // Extract numbered steps as process cards
    const steps = content.match(/^\d+\.\s+(.+)/gm);
    if (steps && steps.length >= 2) {
      this._addCard({
        front: `What are the steps for: ${section}?`,
        back: steps.map(s => s.trim()).join('\n'),
        type: 'process',
        section,
        difficulty: 'hard'
      });
    }

    // Long paragraphs become summary cards
    const sentences = content.split(/[.!?]+/).filter(s => s.trim().length > 20);
    if (sentences.length >= 2) {
      this._addCard({
        front: `Summarize: ${section}`,
        back: sentences.slice(0, 3).map(s => s.trim()).join('. ') + '.',
        type: 'summary',
        section,
        difficulty: 'medium'
      });
    }
  }

  _addCodeCard(section, lang, code) {
    if (code.trim().length < 10) return;
    const preview = code.split('\n').slice(0, 3).join('\n');
    this._addCard({
      front: `What does this ${lang || 'code'} do?\n\n\`\`\`${lang}\n${preview}\n\`\`\``,
      back: `From section "${section}": ${lang ? lang + ' ' : ''}code snippet with ${code.split('\n').length} lines.`,
      type: 'code',
      section,
      difficulty: 'hard',
      meta: { language: lang, lines: code.split('\n').length }
    });
  }

  _addCard(card) {
    card.id = crypto.createHash('md5').update(card.front + card.back).digest('hex').slice(0, 8);
    card.created = new Date().toISOString();
    if (this.difficulty !== 'mixed' && card.difficulty !== this.difficulty) return;
    this.cards.push(card);
  }

  // Export to Anki-compatible TSV
  toAnki() {
    return this.cards.map(c => {
      const front = c.front.replace(/\t/g, ' ').replace(/\n/g, '<br>');
      const back = c.back.replace(/\t/g, ' ').replace(/\n/g, '<br>');
      return `${front}\t${back}\t${c.section}\t${c.difficulty}`;
    }).join('\n');
  }

  // Export as JSON
  toJSON() {
    return JSON.stringify({ cards: this.cards, stats: this.stats() }, null, 2);
  }

  // Export as simple quiz format
  toQuiz() {
    return this.cards.map((c, i) => {
      return `Q${i + 1}. ${c.front}\n\nA: ${c.back}\n---`;
    }).join('\n\n');
  }

  stats() {
    const byType = {};
    const byDifficulty = {};
    for (const c of this.cards) {
      byType[c.type] = (byType[c.type] || 0) + 1;
      byDifficulty[c.difficulty] = (byDifficulty[c.difficulty] || 0) + 1;
    }
    return { total: this.cards.length, byType, byDifficulty };
  }
}

// HTTP server for the sandbox
if (require.main === module) {
  const http = require('http');
  const forge = new FlashcardForge();

  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');

    if (req.method === 'GET' && req.url === '/health') {
      res.end(JSON.stringify({ status: 'ok', version: '1.0.0' }));
      return;
    }

    if (req.method === 'POST' && req.url === '/generate') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', () => {
        try {
          const { markdown, format, options } = JSON.parse(body);
          if (!markdown) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'markdown field required' }));
            return;
          }
          const f = new FlashcardForge(options || {});
          const cards = f.parse(markdown);
          let output;
          switch (format) {
            case 'anki': output = f.toAnki(); break;
            case 'quiz': output = f.toQuiz(); break;
            default: output = f.toJSON();
          }
          res.end(JSON.stringify({ cards: cards.length, stats: f.stats(), output }));
        } catch (e) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: e.message }));
        }
      });
      return;
    }

    if (req.method === 'POST' && req.url === '/batch') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', () => {
        try {
          const { files } = JSON.parse(body);
          if (!Array.isArray(files)) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'files array required' }));
            return;
          }
          const results = files.map(f => {
            const forge = new FlashcardForge(f.options || {});
            const cards = forge.parse(f.markdown || '');
            return { name: f.name, cards: cards.length, stats: forge.stats() };
          });
          res.end(JSON.stringify({ processed: results.length, results }));
        } catch (e) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: e.message }));
        }
      });
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'Not found. Use POST /generate or POST /batch' }));
  });

  const PORT = process.env.PORT || 3000;
  server.listen(PORT, () => console.log(`Flashcard Forge running on :${PORT}`));
}

module.exports = { FlashcardForge };
