/* app.js — release build (no debug output) */
(function(){
  let wordlist = [];
  fetch('wordlist.txt')
    .then(res => res.text())
    .then(text => {
      wordlist = text.toUpperCase().split(/\r?\n/).map(w => w.trim()).filter(Boolean);
    });

  const canvas = document.getElementById("canvas");
  const preview = document.getElementById("preview");
  const croppedPreview = document.getElementById("croppedPreview");
  const rawOCR = document.getElementById("rawOCR");
  const resultsList = document.getElementById("results");
  const fileInput = document.getElementById("fileInput");
  const generateBtn = document.getElementById("generateBtn");

  fileInput.addEventListener('change', loadImage);
  generateBtn.addEventListener('click', generate);

  function loadImage(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        preview.src = reader.result;
        preview.style.display = "block";

        const cropHeight = 240;
        canvas.width = img.width;
        canvas.height = cropHeight;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, img.height - cropHeight, img.width, cropHeight, 0, 0, img.width, cropHeight);

        const cropped = canvas.toDataURL();
        croppedPreview.src = cropped;
        croppedPreview.style.display = "block";

        processOCR(cropped);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  const TESS_OPTS = {
    workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@2.1.1/dist/worker.min.js',
    corePath:   'https://cdn.jsdelivr.net/npm/tesseract.js-core@2.2.0/tesseract-core.wasm.js',
    langPath:   'https://tessdata.projectnaptha.com/4.0.0_fast'
  };

  function processOCR(imageData) {
    rawOCR.textContent = "Processing OCR...";
    Tesseract.recognize(imageData, 'eng', TESS_OPTS)
      .then(({ data: { text } }) => {
        rawOCR.textContent = `OCR Result: ${text}`;
        let lettersOnly = text.toUpperCase().replace(/[^A-Z$&]/g, "").replace(/&/g, "");
        document.getElementById("manualInput").value = lettersOnly.slice(0, 7);
      })
      .catch(err => {
        rawOCR.textContent = `Error: ${err}`;
      });
  }

  function getAllValidWords(letters, extraLetter, position, specificIndex) {
    const results = [];
    const rack = {};
    (letters.replace(/\$/g, '') + extraLetter).split('').forEach(c => rack[c] = (rack[c] || 0) + 1);
    const blanks = (letters.match(/\$/g) || []).length;

    for (const word of wordlist) {
      if (word.length < 2 || word.length > 8) continue;
      if (!word.includes(extraLetter)) continue;

      if (position === 'start' && word[0] !== extraLetter) continue;
      if (position === 'end' && word[word.length - 1] !== extraLetter) continue;
      if (position === 'specific') {
        const index = parseInt(specificIndex, 10) - 1;
        if (isNaN(index) || index < 0 || index >= word.length || word[index] !== extraLetter) continue;
      }

      const temp = {};
      let blanksLeft = blanks;
      let valid = true;
      let blankPositions = [];
      let extraPositions = [];
      for (let i = 0; i < word.length; i++) {
        const c = word[i];
        temp[c] = (temp[c] || 0) + 1;
        if (c === extraLetter) extraPositions.push(i);
        if (!rack[c] || temp[c] > rack[c]) {
          if (blanksLeft > 0) {
            blanksLeft--;
            blankPositions.push(i);
          } else { valid = false; break; }
        }
      }
      if (valid) results.push({ word, blankPositions, extraPositions });
    }
    return results;
  }

  function getScore(word, blankPositions) {
    const scores = {A:1,B:4,C:4,D:2,E:1,F:4,G:3,H:3,I:1,J:10,K:5,L:2,M:4,N:2,O:1,P:4,Q:10,R:1,S:1,T:1,U:2,V:5,W:4,X:8,Y:3,Z:10};
    const blankSet = new Set(blankPositions || []);
    return word.split("").reduce((sum, c, i) => blankSet.has(i) ? sum + 1 : sum + (scores[c] || 0), 0);
  }

  function highlightTiles(word, blankPositions, extraPositions) {
    let result = '';
    for (let i = 0; i < word.length; i++) {
      if (blankPositions.includes(i)) result += `<span class="blank-tile">${word[i]}</span>`;
      else if (extraPositions.includes(i)) result += `<span class="extra-tile">${word[i]}</span>`;
      else result += word[i];
    }
    return result;
  }

  function generate() {
    const rawLetters = document.getElementById("manualInput").value.toUpperCase().replace(/[^A-Z$&]/g, "");
    const letters = rawLetters.replace(/&/g, "");
    const extraLetters = document.getElementById("extraLetter").value.toUpperCase().replace(/[^A-Z]/g, "");
    const position = document.getElementById("position").value;
    const specificIndex = document.getElementById("specificIndex").value;

    if (rawLetters.length !== 7 || extraLetters.length < 1) {
      alert("Enter exactly 7 base letters (use $ for blanks, & counts toward rack size but is ignored in search) and at least one extra letter.");
      return;
    }

    let allResults = new Map();
    for (const extraLetter of extraLetters) {
      const words = getAllValidWords(letters, extraLetter, position, specificIndex);
      words.forEach(obj => {
        const existing = allResults.get(obj.word);
        if (existing) {
          const mergedBlanks = Array.from(new Set([...existing.blankPositions, ...obj.blankPositions]));
          const mergedExtras = Array.from(new Set([...existing.extraPositions, ...obj.extraPositions]));
          allResults.set(obj.word, { blankPositions: mergedBlanks, extraPositions: mergedExtras });
        } else {
          allResults.set(obj.word, { blankPositions: obj.blankPositions, extraPositions: obj.extraPositions });
        }
      });
    }

    const sorted = Array.from(allResults.keys()).sort((a, b) => {
      const scoreB = getScore(b, allResults.get(b).blankPositions);
      const scoreA = getScore(a, allResults.get(a).blankPositions);
      return scoreB - scoreA || a.localeCompare(b);
    });

    resultsList.innerHTML = "";
    sorted.forEach(word => {
      const li = document.createElement("li");
      const { blankPositions, extraPositions } = allResults.get(word);
      li.innerHTML = `<strong>${highlightTiles(word, blankPositions, extraPositions)}</strong> (${getScore(word, blankPositions)} pts)`;
      li.onclick = () => fetchDefinition(word);
      resultsList.appendChild(li);
    });
  }

  function fetchDefinition(word) {
    const definitionBox = document.getElementById("definitionBox");
    const definitionContent = document.getElementById("definitionContent");
    definitionBox.style.display = "block";
    definitionContent.textContent = "Looking up definition...";
    fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${word}`)
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data) && data[0]?.meanings?.length) {
          let defs = [];
          data[0].meanings.forEach(m => m.definitions.forEach(d => defs.push(d.definition)));
          definitionContent.innerHTML = `<strong>${word}</strong><br>` + defs.slice(0,3).join("<br>");
        } else {
          definitionContent.textContent = "No definition found.";
        }
      })
      .catch(() => { definitionContent.textContent = "Error fetching definition."; });
  }

  document.getElementById("closeDef").addEventListener("click", function() {
    document.getElementById("definitionBox").style.display = "none";
  });
})();