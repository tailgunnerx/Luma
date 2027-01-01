# Luma for Windows

Luma brings your VRM avatars to the Windows desktop. Chat by text or voice, switch to a close-up portrait, or let up to four companions walk around your screen. Give each companion a name, personality and voice. Pick a nameplate to choose who answers.

Built with Rust, Tauri and Three.js. Use Ollama for local conversations or connect a supported cloud provider.

![Portrait view with Mira’s voice and personality settings](docs/images/companions.png)

## Try Luma

This is a **source preview**. Bring a self-contained VRM file and a chat provider. The repository does not include an installer, character models or voice weights.

Install Git, Node.js 22.12 or later, Rust with the MSVC toolchain, Visual Studio C++ Build Tools and Microsoft Edge WebView2. Build from PowerShell.

~~~powershell
git clone https://github.com/tailgunnerx/Luma.git
cd Luma
npm ci
npm run build
cargo build --release
.\target\release\luma.exe
~~~

Choose your VRM and chat provider in Setup. For local chat, start Ollama and select an installed model. The microphone starts off. Return to the wizard from **Settings → Run setup again**.

## Full-body view

![Full-body view and a fictional chat with Mira about stargazing](docs/images/conversation.png)

Both screenshots use a fictional demo profile and scripted dialogue. AvatarSample_A by VRoid Project appears in the screenshots only.

Microphone transcription and F5 speech require a separately configured local bridge. The bridge is not bundled. The service launcher is an example for an existing installation. Check its paths before use.

## First conversation

1. Select a companion or browse for a self-contained VRM avatar. The imported copy is stored in the local library. Conversation temporarily replaces the setup panel. Close Conversation or use Resume setup to return. The service check looks for Ollama on 11434, the Whisper bridge on 8000, F5-TTS on 7860 and the three Piper files. A green check means the service responds or files are present. Use Test connection and Preview voice to verify inference.
2. Choose Ollama and qwen3:8b for local chat. Already installed models use their Ollama names. To load a local .gguf file, click Browse for GGUF, confirm the file path, then Import into Ollama. Wait for the installed name and click Test and continue. A new Ollama tag is created. The original file is left in place. Cloud models use the provider model ID and key. Luma uses 18 GPU layers for this model to share graphics memory with voice and rendering. Test connection sends a short prompt to the selected provider.
3. Preview Kokoro Heart, Bella or Emma. Heart is the default when Kokoro is installed. Piper Amy, Jenny, Lessac and Microsoft Zira are alternatives. For F5, choose a reference from the second dropdown. Available references depend on your bridge. Import your own authorized short clean WAV with its exact transcript for another speaker. Companions can override the shared voice. Preview that override from the Companions panel. Select the input device. Start listening enables hands-free conversation and can send recognized speech to the selected chat provider. Test microphone records four seconds and shows the local transcript without sending it to chat. For hands-free chat, talk in English and pause for about a second. The meter follows input. Listening pauses during replies, then resumes. The square interrupts speech. Click the mic again to turn it off.
4. Choose a view. The arrow opens a separate full-body window. Drag its backdrop to move it, use the lower-right grip to resize and the top controls to trigger a greeting, change the backdrop or return. The main box keeps its size when a companion detaches. Use the lower-right grips to resize the panel and side drawer. The face icon switches between portrait and full-body views. Character motion follows nearby pointer movement. One pop-out is supported. Footprints switches the other companions between panel and walking modes. Drag a character to reposition it in desktop mode.

## Transparent portraits and idle motion

Click the face button for Portrait view, then the overlapping circles for Transparent background. Pause the pointer for 2.4 seconds to hide the toolbar, plaques and dock. Move over a character to reveal the controls. The mic stays indicated during hands-free listening. Full body restores the panel backdrop. The detached window has its own portrait and background toggles.

Settings → System → Idle motion offers Original motions, Varied · relaxed and Varied · lively. Relaxed is the default. Hiyori cycles through three local Live2D clips. For VRMs, Luma reads idle_loop.vrma from the installed AIRI archive when available. Otherwise it uses the built-in breathing and gaze animation. The installation-dependent motions are not distributed with Luma.

## Companions and memory

Use the people button to show, hide, sort and rename characters or edit their personality, size and walking. Up to four can be visible. Pick a plaque to direct the conversation. Reactions use English keywords and punctuation from messages, voice transcripts and replies. Audio level drives mouth movement. Available facial expressions depend on each rig. Live2D uses its existing motions while moving across the desktop. VRM models use animated joints for stepping.

The layout and settings are stored locally. Optional check-ins run only in local Ollama mode, with the mic off. Enable saved chats to use the recent tone option in Companions. Settings → System → Save chats on this PC is optional. When enabled it keeps up to 30 recent messages per conversation for 24 conversations, grouped by companion and endpoint. This uses local WebView storage. Turning it off erases saved chats, while the current session remains in memory. Use Clear all chats to clear the session too.

## Connections

Ollama stays on localhost. OpenAI, Gemini, Groq, OpenRouter and custom HTTPS OpenAI-compatible endpoints accept a model ID and a session key. Enter keys only in the key field. The Gemini configured-key button appears when the process inherits OPENAI_API_KEY and OPENAI_BASE_URL set for Google's v1beta/openai endpoint. Luma restricts use of that key to the exact Gemini endpoint. Cloud chat sends typed or transcribed text, personality and recent history to the provider. Audio processing stays on the PC. Cloud tests may count toward provider usage.

Closing Luma leaves these independent services running. F5 uses the voice references configured in that bridge. Whisper uses the bridge's local English model and temporary files. Piper and Zira can speak independently of that bridge.

## Optional voices and local assets

For Kokoro, run py -3.11 install_kokoro.py. The installer uses the model-files-v1.0 release of thewh1teagle/kokoro-onnx on GitHub. For Piper, run py -3.11 install_voices.py. This creates a dedicated environment in %LOCALAPPDATA%\Luma\speech and downloads models and model cards from https://huggingface.co/rhasspy/piper-voices. Review each model card before redistributing. Microsoft Zira requires the desktop English voice installed on Windows.

VRMs live in %APPDATA%\studio.luma.companion\models. The Live2D entry depends on a local AIRI installation and supported Cubism runtime. Use only assets and voice references you have permission to use.
