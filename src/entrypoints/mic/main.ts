// Chrome cannot show the microphone prompt inside a side panel, so Proofrun
// asks for it once here, in a normal tab. The permission then covers the panel.
const $ = (id: string) => document.getElementById(id)!;

function show(icon: string, title: string, body: string, tone: 'ok' | 'bad') {
  $('icon').textContent = icon;
  $('title').textContent = title;
  $('title').className = tone;
  $('body').textContent = body;
}

async function ask() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    show(
      '✅',
      'Microphone allowed',
      'Go back to the Proofrun side panel and press 🎤 to speak. This tab closes by itself.',
      'ok',
    );
    $('allow').hidden = true;
    setTimeout(() => window.close(), 2500);
  } catch (err) {
    const denied = (err as DOMException).name === 'NotAllowedError';
    show(
      '🚫',
      denied ? 'Microphone blocked' : 'No microphone found',
      denied
        ? 'Click the microphone icon at the right end of the address bar, choose "Always allow", then press the button again.'
        : 'Connect or turn on a microphone, then press the button again.',
      'bad',
    );
  }
}

$('allow').addEventListener('click', () => void ask());
void ask();
