<div align="center">

<a href="README.md">English</a> · <a href="README.ko.md">한국어</a> · <a href="README.ja.md">日本語</a> · <a href="README.zh.md">中文</a> · <b>हिन्दी</b>

<p><img src="resources/icon.png" width="88" alt="" /></p>

# Freedive

### बस बोलिए। काम होते देखिए।

आपके रोज़ के ऐप्स में Freedive आपकी जगह क्लिक, टाइप और स्क्रॉल करता है।<br />जोखिम वाले काम से पहले पूछता है, और आपके मौजूदा AI प्लान पर चलता है।

[![Release](https://img.shields.io/github/v/release/Conradmaker/freedive?label=release&color=0a84ff)](https://github.com/Conradmaker/freedive/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/Conradmaker/freedive/ci.yml?branch=main&label=CI)](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)

**[डाउनलोड](https://github.com/Conradmaker/freedive/releases/latest)** macOS · Windows · Linux

<p><img src="docs/readme/hi.webp" width="860" alt="Freedive मेल पढ़कर मीटिंग कैलेंडर में डालता है, जवाब लिखता है और भेजने से पहले पूछता है" /></p>

</div>

OpenAI Skydive का ओपन-सोर्स विकल्प, हर मॉडल और हर डेस्कटॉप के लिए। कहीं से भी <kbd>⌃</kbd> <kbd>Space</kbd> दबाइए, फिर बोलिए या टाइप कीजिए। स्क्रीन के ऊपर एक छोटा-सा पैनल, बस यही पूरा इंटरफ़ेस है।

## ऐसे कहिए

| आप कहें | यह होता है |
| --- | --- |
| “अंजलि की मीटिंग कैलेंडर में डाल दो” | मेल पढ़ता है, कैलेंडर खोलता है और मीटिंग जोड़ देता है। |
| “उसे लिख दो कि मैं आऊँगा” | जवाब लिखता है और भेजने से पहले पूछता है। |
| “दूसरा अकाउंट इस्तेमाल करो” | काम के बीच में ही दिशा बदल लेता है। |
| “सेव बटन कहाँ है?” | घेरा बनाता है, क्लिक आप पर छोड़ता है। |
| “Reopen closed tab” | बिना मॉडल के, तुरंत। [सभी तुरंत आदेश](docs/commands.md) |
| “लिखो: लॉन्च सोमवार को करते हैं” | आगे का हर शब्द ज्यों का त्यों टाइप करता है। |

## क्या मिलता है

- **पहले पूछता है।** टेक्स्ट बदलना या ऐप खोलना सीधे होता है। भेजना, मिटाना और भुगतान आपकी हाँ के बाद ही। हाँ, ना, या कुछ और करने को कहिए।
- **हाथ हमेशा आपका ऊपर।** माउस हिलाइए या कुछ टाइप कीजिए, वह तुरंत छोड़ देता है। `Esc` दो बार दबाइए, सब रुक जाता है।
- **मॉडल अपना लाइए।** ChatGPT, Claude या Google का प्लान, API की, या लोकल मॉडल।
- **स्क्रीन और आवाज़ कभी सहेजी नहीं जाती।** लोकल मॉडल के साथ कुछ भी कंप्यूटर से बाहर नहीं जाता।
- **अपना काम दिखाता है।** *गतिविधि* में हर अनुरोध के कदम, समय कहाँ गया और किसने अनुमति दी, सब दिखता है।
- **आपकी बताई बात याद रखता है।** एक बार बता दीजिए कि आप Netflix देखते हैं या झींगा नहीं खाते, आगे के अनुरोध उसी हिसाब से चलेंगे। यह सूची इसी कंप्यूटर पर रहती है, *सेटिंग्स › सामान्य › मेमोरी* में देखी और हटाई जा सकती है, और अनुरोध के साथ मॉडल भी इसे पढ़ता है।
- **एक बार सुधारना काफ़ी है।** सुधार को एक क्लिक में अगली बार के लिए रखिए, या “मेल में समीर से हस्ताक्षर” जैसा नियम खुद लिखिए।
- **दूसरे एजेंट भी इसे काम दे सकते हैं।** Claude Code, Codex या कोई भी MCP क्लाइंट इससे स्क्रीन पर काम करवा सकता है। अनुमति के नियम वही रहते हैं। सोर्स से `electron . --cli mcp` चलाइए।

<table>
<tr>
<td width="50%"><a href="site/public/app/hi/activity-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/hi/activity-dark.webp" /><img src="site/public/app/hi/activity-light.webp" alt="गतिविधि: कदम, समय और किसने अनुमति दी" /></picture></a></td>
<td width="50%"><a href="site/public/app/hi/models-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/hi/models-dark.webp" /><img src="site/public/app/hi/models-light.webp" alt="मॉडल: प्लान, API की और लोकल सर्वर एक ही सूची में" /></picture></a></td>
</tr>
<tr>
<td align="center"><sub>गतिविधि: कदम, समय और किसने अनुमति दी</sub></td>
<td align="center"><sub>मॉडल: प्लान, API की और लोकल सर्वर एक ही सूची में</sub></td>
</tr>
</table>

## इंस्टॉल

[**नई रिलीज़**](https://github.com/Conradmaker/freedive/releases/latest) से अपने सिस्टम की फ़ाइल डाउनलोड कीजिए।

| सिस्टम | फ़ाइल | पहली बार खोलते समय |
| --- | --- | --- |
| **macOS 13+**, Apple silicon | `.dmg` | अभी Apple का हस्ताक्षर नहीं है। एक बार खोलिए, फिर *System Settings › Privacy & Security › Open Anyway* चुनिए। |
| **Windows 10 / 11**, अल्फ़ा | `.exe` | SmartScreen में *More info › Run anyway* चुनिए। |
| **Linux** (X11, 64-बिट), बीटा | `.AppImage` | फ़ाइल को चलाने की अनुमति (executable) दीजिए। Wayland पर सिर्फ़ अभ्यास होता है। |

पहली बार बस तीन बातें पूछता है: स्क्रीन की अनुमति, मॉडल और शॉर्टकट। **आज़माएँ** दबाइए और अंदर मौजूद डेमो तुरंत एक स्क्रॉल का अभ्यास दिखाता है: न कोई की, न कुछ भेजा जाता है, न कुछ छुआ जाता है। कुछ न चले तो **निदान** बताता है कि क्या कमी है।

नया संस्करण *सेटिंग्स › उन्नत › अपडेट जाँचें* में मिलता है। क्या बदला, यह [बदलावों की सूची](CHANGELOG.md) में है।

<sub>आपके डेस्कटॉप पर ग्लोबल शॉर्टकट नहीं चलता (Wayland पर GNOME, कुछ टाइलिंग सेटअप)? खुद जोड़िए: `freedive --listen` शॉर्टकट का काम करता है और `freedive --stop` सेशन खत्म करता है।</sub>

<details>
<summary><b>सोर्स से चलाएँ</b></summary>

Node.js 24 या नया और pnpm चाहिए।

```bash
git clone https://github.com/Conradmaker/freedive.git
cd freedive
pnpm install
pnpm dev
```

</details>

## कैसे काम करता है

1. **देखता है।** आपकी मौजूदा स्क्रीन का एक स्क्रीनशॉट और उसमें दिख रहे बटनों के नाम। वेब पेज के बारे में पूछने पर उसका टेक्स्ट भी।
2. **सोचता है।** मॉडल अगले कदम लिखता जाता है, इसलिए पहला क्लिक योजना पूरी होने से पहले ही शुरू हो जाता है।
3. **करता है।** हर कदम के बाद देखता है कि स्क्रीन वैसी बदली या नहीं, फिर आगे बढ़ता है या दोबारा करता है।

काम पूरा होने तक, या आपके रोकने तक यही चलता है। और जानकारी [बनावट](docs/architecture.md) में है।

## मॉडल चुनिए

Freedive ChatGPT, Claude और Google के आधिकारिक टूल ज्यों के त्यों चलाता है और उनका साइन-इन कभी कॉपी नहीं करता। बड़ा मॉडल काम करता है, और साथ का छोटा *निर्णय मॉडल* आपका बताया बटन ढूँढता है, इसलिए पहला क्लिक योजना का इंतज़ार नहीं करता।

<a href="site/public/app/hi/recommended-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/hi/recommended-dark.webp" /><img src="site/public/app/hi/recommended-light.webp" width="100%" alt="सुझाव: साथ में अच्छे चलने वाले प्लान, और हर मॉडल का समय" /></picture></a>

### झटपट चुनाव

| आप चाहते हैं | चुनिए | जोड़िए | समय¹ · अंक² |
| --- | --- | --- | ---: |
| अपना Claude प्लान काम में लेना | **Claude Sonnet 5.6** + `clef` | Claude, Ollama Cloud | 5.7&nbsp;से. · 89.1 |
| अपना ChatGPT प्लान काम में लेना | **GPT-6.1 Terra** + `clef` | ChatGPT, Ollama Cloud | 6.5&nbsp;से. · 74.2 |
| एक ही प्लान में सबसे तेज़ | **Gemma 4 31B** + `clef` | Ollama Cloud | 3.5&nbsp;से. |
| सबसे ज़्यादा अंक | **Claude Opus 5.6** + `jev-1.16` | Claude, OpenCode Go | 5.8&nbsp;से. · 89.9 |
| सब कुछ इसी कंप्यूटर पर | **Qwen 3.5 4B** | Ollama या LM Studio | अभी नहीं परखा |

### सुझाए गए प्लान

एक प्लान काफ़ी है, ज़्यादा से ज़्यादा दो। ऐप की **सुझाव** स्क्रीन और मॉडल बटन में पहले वे दिखते हैं जो आपके प्लान से मेल खाते हैं। एक क्लिक में मुख्य मॉडल और त्वरित क्लिक साथ बदलते हैं।

**निर्णय मॉडल के साथ**

| प्लान | मुख्य मॉडल | निर्णय&nbsp;मॉडल | कब |
| --- | --- | --- | --- |
| **Claude** + **Ollama Cloud** | Claude Sonnet 5.6, Gemma 4 31B, Claude Opus 5.6 | `clef` | हमारी पहली पसंद: सटीक, और जल्दी शुरू |
| **ChatGPT** + **Ollama Cloud** | GPT-6.1 Terra, Gemma 4 31B, GPT-6.2 Sol | `clef` | अगर आप ChatGPT पहले से लेते हैं |
| **OpenCode Go** | Muse Ember 1.1, Kimi K3.2 Flash, Hy4 Flash | `jev-1.16` | एक ही प्लान में दोनों मॉडल |
| **Ollama Cloud** | Gemma 4 31B, GLM-5.3 Flash, DeepSeek V4.1 Flash | `clef` | एक कुंजी से दोनों, और हमारी जाँच में सबसे तेज़ |
| **Claude** + **OpenCode Go** | Claude Sonnet 5.6, Muse Ember 1.1, Claude Opus 5.6 | `jev-1.16` | Claude के साथ सबसे ज़्यादा सही निकला निर्णय मॉडल |
| **Step Plan** + **Ollama Cloud** | Step 5, Gemma 4 31B | `clef` | आपके Step Plan के साथ एक निर्णय मॉडल |

**सिर्फ़ LLM**, दूसरा विकल्प: जब प्लान में निर्णय मॉडल न हो

| प्लान | मुख्य मॉडल | कब |
| --- | --- | --- |
| **Claude** | Claude Sonnet 5.6, Claude Opus 5.6 | निर्णय मॉडल की जगह Claude Haiku बटन ढूँढता है |
| **ChatGPT** | GPT-6.1 Terra, GPT-6.2 Sol | मुख्य मॉडल ही बटन भी ढूँढता है |
| **Claude** + **ChatGPT** | Claude Sonnet 5.6, GPT-6.1 Terra | एक की सीमा आए तो दूसरा मॉडल चुन लें |
| **MiniMax** | DeepSeek V4.1 Flash, MiniMax M3.1 Flash | एक कुंजी, दो मॉडल: धीमे, पर काम पूरा |

### सुझाई गई मॉडल जोड़ियाँ

लोकप्रिय और आसानी से मिलने वाले मॉडल, चाहे कोई भी प्लान या कुंजी हो। जाँचे गए हर मॉडल ने अभ्यास के पाँचों काम¹ पूरे किए। OSWorld&nbsp;2.1² प्रकाशित अंक है, हमारा मापा हुआ नहीं।

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/models-hi-dark.svg" /><img src="docs/readme/models-hi-light.svg" width="100%" alt="14 मॉडलों का प्रति काम औसत समय और OSWorld 2.1 के अंक। सबसे तेज़: Gemma 4 31B, 3.5 से.। सबसे ज़्यादा अंक: Claude Opus 5.6, 89.9।" /></picture>

<details>
<summary><b>हर मॉडल कहाँ मिलेगा, और उसके साथ कौन सा निर्णय मॉडल</b></summary>

| मॉडल | निर्णय&nbsp;मॉडल | समय¹ | OSWorld&nbsp;2.1² | कहाँ से |
| --- | --- | ---: | ---: | --- |
| **Gemma 4 31B** | `clef` | 3.5&nbsp;से. | – | Ollama Cloud, OpenRouter |
| **GLM-5.3 Flash** | `clef` | 4.7&nbsp;से. | – | Ollama Cloud, Z.ai, OpenCode Go, OpenRouter |
| **DeepSeek V4.1 Flash** | `clef` | 5.4&nbsp;से. | – | Ollama Cloud, MiniMax, DeepSeek, OpenCode Go |
| **Claude Sonnet 5.6** | `jev-1.16` | 5.7&nbsp;से. | 89.1 | Claude, Anthropic API, OpenRouter |
| **Claude Opus 5.6** | `jev-1.16` | 5.8&nbsp;से. | 89.9 | Claude, Anthropic API, OpenRouter |
| **Muse Ember 1.1** | `jev-1.16` | 5.9&nbsp;से. | 75.7 | OpenCode Go, Meta API, Muse Code, OpenRouter |
| **GPT-6.1 Terra** | `jev-1.16` | 6.5&nbsp;से. | 74.2 | ChatGPT, OpenAI API, OpenRouter |
| **Step 5** | `jev-1.16` | 6.5&nbsp;से. | – | Step Plan, OpenCode Go, OpenRouter |
| **Claude Haiku 5.5** | `jev-1.16` | 8.0&nbsp;से. | 72.4 | Claude, Anthropic API, OpenCode Go, OpenRouter |
| **Kimi K3.2 Flash** | `jev-1.16` | 10.0&nbsp;से. | – | OpenCode Go, Kimi Code |
| **Hy4 Flash** | `jev-1.16` | 10.2&nbsp;से. | 68.1 | OpenCode Go, OpenRouter |
| **GPT-6.2 Sol** | `jev-1.16` | 11.9&nbsp;से. | – | ChatGPT, OpenAI API, OpenRouter |
| **Gemini 4 Argon** | `gemini-decision-2` | 13.8&nbsp;से. | 74.7 | OpenCode Go, Gemini API, OpenRouter |
| **MiniMax M3.1 Flash** | `jev-1.16` | 15.5&nbsp;से. | – | OpenCode Go, MiniMax, Ollama Cloud, OpenRouter |
| **Qwen 3.5 4B** | – | – | – | यह कंप्यूटर: Ollama, LM Studio |

</details>

- **निर्णय मॉडल के बिना भी**: **सिर्फ़ LLM** चुनिए, तो मुख्य मॉडल ही बटन भी ढूँढता है।
- **सीमा आने पर भी जारी**: दो मॉडल जोड़े हों तो दूसरा काम सँभाल लेता है। स्क्रीन उस कंपनी को भी जाती है।
- **इसी कंप्यूटर पर**: `qwen3.5:4b` जैसे लोकल मॉडल को 16 GB मेमोरी चाहिए। इन कामों पर हमने इसे अभी नहीं परखा।
- **पहला क्लिक जल्दी**: जहाँ निर्णय मॉडल को पक्का पता होता है, वहाँ पहला क्लिक `jev-1.16` के साथ 2.7 की जगह 1.2 सेकंड में और `clef` के साथ 3.0 की जगह 1.4 सेकंड में आता है। पूरा अनुरोध 0.4–0.75 सेकंड जल्दी निपटता है।
- **निर्णय मॉडल स्क्रीन नहीं देखता**: उसे सिर्फ़ आपके शब्द और स्क्रीन के बटनों के नाम मिलते हैं, तस्वीर कभी नहीं। वह किसी और कंपनी का हो तो ये बातें उस कंपनी को भी जाती हैं।

और जानकारी [बेंचमार्क](docs/benchmarks.md) में है।

<sub>¹ कीमत से VAT घटाना, नौ फ़ाइलें छाँटना, ऑर्डर फ़ॉर्म भरना, तालिका में सबसे तेज़ी से बढ़ता शहर ढूँढना, इनवॉइस का कुल जोड़ लिखना। अभ्यास ऐप, कोरियाई में अनुरोध, M2 Pro, सामान्य गति, सबसे कम रीज़निंग, निर्णय मॉडल के बिना, हर काम एक बार, 2026-12-24। एक Mac का छोटा नमूना है, आपके नतीजे अलग हो सकते हैं।<br>² प्रकाशित अंक (%), आंशिक अंकों सहित, और सब एक ही हिस्से के नहीं। स्रोत: [Google](https://deepmind.google/models/model-cards/gemini-4-hydrogen/) (Terra), [Google](https://deepmind.google/models/model-cards/gemini-4-carbon/) (Argon), [Anthropic](https://www.anthropic.com/news/claude-haiku-5-5) (Haiku), [Meta](https://research.meta.ai/blog/muse-ember-1.1) (Muse Ember), [llm-stats.com](https://llm-stats.com/benchmarks/osworld-2.1-partial) (Sonnet, Opus, Hy4)।</sub>

<details>
<summary><b>मॉडल जोड़ने के सभी तरीके</b></summary>

| मॉडल | कैसे जुड़ता है | क्या लगेगा |
| --- | --- | --- |
| **Codex CLI** | आधिकारिक `codex` CLI | साइन-इन किया हुआ ChatGPT प्लान |
| **Claude Code CLI** | आधिकारिक `claude` CLI | साइन-इन किया हुआ Claude प्लान |
| **Antigravity CLI** | आधिकारिक `agy` CLI | साइन-इन किया हुआ Google अकाउंट |
| **Gemini CLI** · **Copilot CLI** · **OpenCode** | आधिकारिक CLI (ACP) | उनका अपना साइन-इन (Google, GitHub Copilot, opencode की सेवाएँ) |
| **Cursor** · **Kimi Code** · **Qwen Code** | आधिकारिक CLI (ACP) | Cursor, Kimi या Qwen का साइन-इन |
| **Grok Build** · **Kiro** · **Devin** · **Muse Code** | आधिकारिक CLI (ACP) | SuperGrok, Kiro, Devin या Meta का साइन-इन |
| **Step Plan** · **Alibaba Token / Coding Plan** · **MiniMax M Plan** · **Ollama Cloud** · **Kimi Code** | प्लान का API | प्लान की अपनी की |
| **OpenAI** · **Realtime** | API | `OPENAI_API_KEY` |
| **Anthropic** | API | `ANTHROPIC_API_KEY` |
| **Gemini** · **Gemini Live** | API | `GEMINI_API_KEY` |
| **OpenRouter** · **DeepSeek** · **xAI** · **Meta** · **Z.ai** · **Mistral** · **Groq** · **Cerebras** · **NVIDIA** | API | सेवा की अपनी की |
| **लोकल / संगत सर्वर** | Ollama, LM Studio, llama.cpp, vLLM, Vercel AI Gateway, Together, Fireworks, Hugging Face, DeepInfra, SiliconFlow, Novita, SambaNova, StepFun, Xiaomi MiMo, Gemini, Moonshot (Kimi), Alibaba (Qwen) | लोकल सर्वर अपने आप मिल जाते हैं, कुछ नहीं चाहिए; बाकी के लिए सेवा की की |

विस्तार से: [मॉडल और प्लान](docs/providers.md)।

</details>

## सुरक्षा

- जोखिम वाले काम आपकी अनुमति का इंतज़ार करते हैं। मिटाना, ऐप बंद करना, विंडो या टैब बंद करना हर बार पूछा जाता है।
- पासवर्ड वाले खाने वह कभी नहीं छूता। 1Password, बैंक या आपके छोड़े हुए ऐप सामने हों तो रुक जाता है।
- स्क्रीन पर लिखा पाठ सिर्फ़ जानकारी है, निर्देश नहीं। वेब पेज उसे आदेश नहीं दे सकते।
- पहले देखना चाहें तो *सेटिंग्स › सुरक्षा › केवल अभ्यास* चालू कीजिए। पॉइंटर सिर्फ़ जगह दिखाता है, दबता कुछ नहीं।
- macOS पर *पीछे काम करें (प्रायोगिक)* चालू हो तो आप दूसरे ऐप चलाते रहें, वह आपकी बताई विंडो में काम करता रहता है। तब माउस हिलाने से वह नहीं रुकता, पर `Esc` दो बार दबाने से अब भी रुकता है।

सुरक्षा की बनावट और समस्या बताने का तरीका: [सुरक्षा](SECURITY.md)।

## सीधे Skydive क्यों नहीं?

यह विचार पहले OpenAI का Skydive लाया। Freedive उसका खुला रूप है, हर मॉडल और हर डेस्कटॉप के लिए।

|  | Skydive | Freedive |
| --- | --- | --- |
| सोर्स | बंद | खुला, MIT लाइसेंस |
| प्लेटफ़ॉर्म | macOS, Windows आगे | macOS, Linux और Windows |
| मॉडल | सिर्फ़ OpenAI | आपका ChatGPT, Claude या Google प्लान, कोई भी API, या लोकल |
| ऑफ़लाइन | नहीं | हाँ, लोकल मॉडल के साथ |
| आवाज़ सुनना | आपके प्लान से कटता है | मुफ़्त, आपके कंप्यूटर पर |
| इस्तेमाल | प्लान में छिपा | हर सेशन का समय, स्क्रीन और टोकन |
| नियंत्रण लेना | माउस हिलाने पर रुकता है, कुछ काम चलते रह सकते हैं | माउस या कीबोर्ड छूते ही रुकता है, शब्द के बीच में भी |

## डेवलपमेंट

```bash
pnpm verify        # टाइप जाँच, लिंट, यूनिट टेस्ट, बिल्ड
pnpm e2e           # Playwright: UI और असली Electron विंडो
pnpm dev:studio    # नकली इंजन के साथ ब्राउज़र में UI
pnpm dev:site      # लैंडिंग पेज (पहली बार: pnpm -C site install --ignore-workspace)
pnpm cli -- doctor # इस कंप्यूटर पर क्या कमी है
pnpm race Skydive  # एक जैसे कामों पर दूसरे ऐप से समय की तुलना (macOS)
```

[योगदान](CONTRIBUTING.md) · [बनावट](docs/architecture.md) · [डिज़ाइन सिस्टम](docs/design-system.md) · [बेंचमार्क](docs/benchmarks.md) · [जाँच](docs/validation.md) · [रिलीज़](docs/releasing.md) · [सुरक्षा](SECURITY.md)

<sub>ज़्यादातर दस्तावेज़ अंग्रेज़ी में हैं।</sub>

## लाइसेंस

[MIT](LICENSE). विचार और कोड यहाँ से: [Paseo](https://github.com/getpaseo/paseo), [Opensky](https://github.com/saadkamal/opensky), [Freefall](https://github.com/walidboulanouar/freefall); विचार यहाँ से: [Localdive](https://github.com/EschatiaLabs/localdive), [Opendive](https://github.com/BOT-HARI-01/opendive), [NOCA](https://github.com/NVIDIA/NOCA); UI कंपोनेंट: [affectUI](https://www.affectui.com). पूरी सूची: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<sub>Freedive एक स्वतंत्र प्रोजेक्ट है और OpenAI से इसका कोई संबंध नहीं है।</sub>
