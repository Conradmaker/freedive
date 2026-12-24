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
- **कुछ भी नहीं रखा जाता।** स्क्रीन और आवाज़ कभी सहेजी नहीं जाती। लोकल मॉडल के साथ कुछ भी कंप्यूटर से बाहर नहीं जाता।
- **अपना काम दिखाता है।** *गतिविधि* में हर अनुरोध के कदम, समय कहाँ गया और किसने अनुमति दी, सब दिखता है।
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

1. **देखता है।** आपकी मौजूदा स्क्रीन का एक स्क्रीनशॉट और उसमें दिख रहे बटनों के नाम।
2. **सोचता है।** मॉडल अगले कदम लिखता जाता है, इसलिए पहला क्लिक योजना पूरी होने से पहले ही शुरू हो जाता है।
3. **करता है।** हर कदम के बाद देखता है कि स्क्रीन वैसी बदली या नहीं, फिर आगे बढ़ता है या दोबारा करता है।

काम पूरा होने तक, या आपके रोकने तक यही चलता है। और जानकारी [बनावट](docs/architecture.md) में है।

## मॉडल चुनिए

Freedive ChatGPT, Claude और Google के आधिकारिक टूल ज्यों के त्यों चलाता है और उनका साइन-इन कभी कॉपी नहीं करता। बड़ा मॉडल काम करता है, और साथ का छोटा *निर्णय मॉडल* आपका बताया बटन ढूँढता है, इसलिए पहला क्लिक योजना का इंतज़ार नहीं करता।

### सुझाई गई जोड़ियाँ

आपके जोड़े हुए प्लान के हिसाब से ऐप सही जोड़ी सुझाता है (मॉडल बटन › **सुझाव**)। एक क्लिक में दोनों सेट हो जाते हैं। नीचे की हर जोड़ी ने अभ्यास के पाँचों काम पूरे किए।

| आपको चाहिए | मॉडल | निर्णय मॉडल | क्या लगेगा | औसत समय¹ |
| --- | --- | --- | --- | ---: |
| सबसे तेज़ शुरुआत | **Ollama** `gemma4:31b` | – | Ollama Cloud की | 3.5 से. |
| तेज़ और सटीक | **Claude Sonnet** | `clef` | Claude प्लान, Ollama की | 5.7 से. |
| एक साइन-इन में दोनों | **OpenCode Go** `muse-ember-1.1` | `jev-1.16` | OpenCode Go | 5.9 से. |
| लंबे कामों में स्थिर | **Codex** `gpt-6.1-terra` | `clef` | ChatGPT प्लान, Ollama की | 6.5 से. |
| हर काम में ठीक | **Step** `step-5` | `clef` | Step Plan, Ollama की | 6.5 से. |
| आराम से, पर पूरा | **MiniMax** `DeepSeek-Flash` | `clef` | MiniMax प्लान, Ollama की | 9.3 से. |

- **सीमा आने पर भी जारी**: दो मॉडल जोड़े हों तो दूसरा काम सँभाल लेता है। स्क्रीन उस कंपनी को भी जाती है।
- **इसी कंप्यूटर पर**: `qwen3.5:4b` जैसे लोकल मॉडल को 16 GB मेमोरी चाहिए। इन कामों पर हमने इसे अभी नहीं परखा।

जहाँ निर्णय मॉडल को पक्का पता होता है, वहाँ पहला क्लिक `jev-1.16` के साथ 2.7 की जगह 1.2 सेकंड में और `clef` के साथ 3.0 की जगह 1.4 सेकंड में आता है। पूरा अनुरोध 0.4–0.75 सेकंड जल्दी निपटता है। उसे सिर्फ़ आपके शब्द और स्क्रीन के बटनों के नाम मिलते हैं, तस्वीर कभी नहीं। वह किसी और कंपनी का हो तो ये बातें उस कंपनी को भी जाती हैं। और जानकारी [बेंचमार्क](docs/benchmarks.md) में है।

<sub>¹ कीमत से VAT घटाना, नौ फ़ाइलें छाँटना, ऑर्डर फ़ॉर्म भरना, तालिका में सबसे तेज़ी से बढ़ता शहर ढूँढना, इनवॉइस का कुल जोड़ लिखना। अभ्यास ऐप, कोरियाई में अनुरोध, M2 Pro, सामान्य गति, सबसे कम रीज़निंग, हर काम एक बार, 2026-12-24। एक Mac का छोटा नमूना है, आपके नतीजे अलग हो सकते हैं।</sub>

<details>
<summary><b>मॉडल जोड़ने के सभी तरीके</b></summary>

| मॉडल | कैसे जुड़ता है | क्या लगेगा |
| --- | --- | --- |
| **Codex CLI** | आधिकारिक `codex` CLI | साइन-इन किया हुआ ChatGPT प्लान |
| **Claude Code CLI** | आधिकारिक `claude` CLI | साइन-इन किया हुआ Claude प्लान |
| **Antigravity CLI** | आधिकारिक `agy` CLI | साइन-इन किया हुआ Google अकाउंट |
| **Gemini CLI** · **Copilot CLI** · **OpenCode** | आधिकारिक CLI (ACP) | उनका अपना साइन-इन (Google, GitHub Copilot, opencode की सेवाएँ) |
| **Cursor** · **Kimi Code** · **Qwen Code** | आधिकारिक CLI (ACP) | Cursor, Kimi या Qwen का साइन-इन |
| **Step Plan** · **Alibaba Token / Coding Plan** · **MiniMax M Plan** · **Ollama Cloud** · **Kimi Code** | प्लान का API | प्लान की अपनी की |
| **OpenAI** · **Realtime** | API | `OPENAI_API_KEY` |
| **Anthropic** | API | `ANTHROPIC_API_KEY` |
| **Gemini** · **Gemini Live** | API | `GEMINI_API_KEY` |
| **लोकल / संगत सर्वर** | Ollama, LM Studio, llama.cpp, vLLM, OpenRouter, Vercel AI Gateway, Groq, DeepSeek, xAI, Mistral, Together, Fireworks, Cerebras, Ollama Cloud, Gemini, Moonshot (Kimi), Alibaba (Qwen), Z.ai (GLM) | लोकल सर्वर अपने आप मिल जाते हैं, कुछ नहीं चाहिए; बाकी के लिए सेवा की की |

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
