// Tabella 2 — Intelligenza Artificiale: fonti fornite da Raoul (Gemini Deep Research), riportate alla lettera.
export const SOURCES_HEAD: string[] = ["#", "Categoria", "Fonte / Nome", "Handle / ID", "URL / Endpoint Automatico", "Mercato", "Tier", "Metodo Acquisizione"];
export const SOURCES: string[][] = [
[
"1",
"Lab Primari USA/EU",
"OpenAI",
"@OpenAI · GH: openai",
"https://openai.com/news/rss.xml (+ status.openai.com, github.com/openai)",
"EN/US",
"Tier 1 (Gratis)",
"RSS nativo + GH .atom + Status feed"
],
[
"2",
"Lab Primari USA/EU",
"Anthropic / Claude",
"@AnthropicAI · GH: anthropics",
"Mirror RSS Alan Turing (ai-rss-feeds) + https://status.claude.com/history.rss + /engineering",
"EN/US",
"Tier 1 + Tier 2",
"Mirror RSS gratuito + GH .atom + Apify HTTP /engineering"
],
[
"3",
"Lab Primari USA/EU",
"Google DeepMind & Google AI",
"@GoogleDeepMind",
"https://deepmind.google/blog/rss.xml · https://blog.google/innovation-and-ai/technology/ai/rss/ · https://research.google/blog/rss/",
"EN/US-UK",
"Tier 1 (Gratis)",
"Tre feed RSS ufficiali nativi"
],
[
"4",
"Lab Primari USA/EU",
"Meta AI",
"GH: meta-llama · HF: AI-at-Meta",
"https://ai.meta.com/blog/ · https://engineering.fb.com/feed/",
"EN/US",
"Tier 1 + Tier 2",
"Apify HTTP Crawler (ai.meta.com/blog) + RSS engineering.fb.com + HF/GH"
],
[
"5",
"Lab Primari USA/EU",
"NVIDIA AI",
"GH: nvidia · HF: nvidia",
"https://blogs.nvidia.com/feed/ · https://developer.nvidia.com/blog/feed/",
"EN/US",
"Tier 1 (Gratis)",
"Doppio RSS ufficiale + Hugging Face API"
],
[
"6",
"Lab Primari USA/EU",
"xAI / SpaceXAI",
"GH: xai-org · HF: xai-org",
"Mirror RSS Alan Turing (spacexsi.com/news) + github.com/xai-org",
"EN/US",
"Tier 1 (Gratis)",
"Mirror RSS gratuito + GH .atom"
],
[
"7",
"Lab Primari USA/EU",
"Microsoft AI & Research",
"GH: microsoft · HF: microsoft",
"https://www.microsoft.com/en-us/research/feed/ · https://microsoft.ai/",
"EN/US",
"Tier 1 + Tier 2",
"RSS MSR nativo + Apify HTTP Crawler su microsoft.ai"
],
[
"8",
"Lab Primari USA/EU",
"Hugging Face",
"GH: huggingface",
"https://huggingface.co/blog/feed.xml",
"EN/US-EU",
"Tier 1 (Gratis)",
"RSS nativo + HF API + GH .atom"
],
[
"9",
"Istituti Ricerca USA",
"Stanford HAI (& SAIL)",
"hai.stanford.edu",
"https://hai.stanford.edu/rss.xml · http://ai.stanford.edu/blog/feed.xml",
"EN/US",
"Tier 1 + Tier 2",
"RSS HAI/SAIL (fallback Apify HTTP /news)"
],
[
"10",
"Istituti Ricerca USA",
"MIT CSAIL",
"news.mit.edu/clp/csail",
"https://news.mit.edu/topic/mitcomputers-rss.xml",
"EN/US",
"Tier 1 (Gratis)",
"RSS ufficiale MIT News"
],
[
"11",
"Istituti Ricerca USA",
"Berkeley BAIR",
"bair.berkeley.edu",
"https://bair.berkeley.edu/blog/feed.xml",
"EN/US",
"Tier 1 (Gratis)",
"RSS nativo"
],
[
"12",
"Istituti Ricerca USA",
"Allen Institute for AI (Ai2)",
"GH/HF: allenai",
"Mirror RSS Alan Turing (feeds/allenai-news.xml) + huggingface.co/allenai",
"EN/US",
"Tier 1 (Gratis)",
"Mirror RSS gratuito + HF API + GH .atom"
],
[
"13",
"Istituti Ricerca USA",
"Epoch AI",
"epoch.ai",
"https://epoch.ai/latest (RSS) + https://epoch.ai/data/all_ai_models.csv",
"EN/US-Global",
"Tier 1 (Gratis)",
"RSS blog + ingestione CSV aperto"
],
[
"14",
"Lab Primari USA/EU",
"Mistral AI",
"mistral.ai",
"Mirror RSS Alan Turing (ai-rss-feeds -> Mistral News)",
"EN/EU",
"Tier 1 (Gratis)",
"Mirror RSS gratuito Alan Turing"
],
[
"15",
"Lab Primari Cina",
"DeepSeek",
"GH/HF: deepseek-ai",
"https://huggingface.co/deepseek-ai · https://api-docs.deepseek.com/news/",
"ZH-EN/CN",
"Tier 1 + Tier 2",
"HF API + GH .atom + Apify HTTP Crawler /news"
],
[
"16",
"Lab Primari Cina",
"Qwen / Alibaba Cloud",
"GH: QwenLM · HF: Qwen",
"https://huggingface.co/Qwen · https://qwenlm.github.io/blog/",
"ZH-EN/CN",
"Tier 1 (Gratis)",
"HF API + GH .atom + fetch HTML qwenlm.github.io"
],
[
"17",
"Lab Primari Cina",
"Zhipu AI / Z.ai (GLM)",
"GH/HF: zai-org",
"https://huggingface.co/zai-org · https://z.ai/blog/",
"ZH-EN/CN",
"Tier 1 + Tier 2",
"HF API + GH .atom + Apify HTTP Crawler z.ai/blog"
],
[
"18",
"Lab Primari Cina",
"Moonshot AI (Kimi)",
"GH: MoonshotAI · HF: moonshotai",
"https://huggingface.co/moonshotai · https://github.com/MoonshotAI",
"ZH-EN/CN",
"Tier 1 (Gratis)",
"HF API + GH .atom"
],
[
"19",
"Lab Primari Cina",
"MiniMax",
"GH: MiniMax-AI · HF: MiniMaxAI",
"https://huggingface.co/MiniMaxAI · https://github.com/MiniMax-AI",
"ZH-EN/CN",
"Tier 1 (Gratis)",
"HF API + GH .atom"
],
[
"20",
"Lab Primari Cina",
"ByteDance Seed",
"GH/HF: ByteDance-Seed",
"https://huggingface.co/ByteDance-Seed · https://seed.bytedance.com/",
"ZH-EN/CN",
"Tier 1 + Tier 2",
"HF API + GH .atom (+ verl) + Apify HTTP Crawler"
],
[
"21",
"Lab Primari Cina",
"Baidu (ERNIE / PaddlePaddle)",
"GH: PaddlePaddle · HF: baidu",
"https://huggingface.co/baidu · https://github.com/PaddlePaddle/ERNIE",
"ZH-EN/CN",
"Tier 1 (Gratis)",
"HF API + GH .atom"
],
[
"22",
"Instagram",
"OpenAI",
"@openai",
"https://www.instagram.com/openai/",
"EN/US",
"Tier 2 (Apify)",
"apify/instagram-scraper (settimanale)"
],
[
"23",
"Instagram",
"NVIDIA / NVIDIA AI",
"@nvidia (@nvidiaai)",
"https://www.instagram.com/nvidia/ (+ /nvidiaai/)",
"EN/US",
"Tier 2 (Apify)",
"apify/instagram-scraper (settimanale)"
],
[
"24",
"Instagram",
"Claude (Anthropic)",
"@claudeai",
"https://www.instagram.com/claudeai/",
"EN/US",
"Tier 2 (Apify)",
"apify/instagram-scraper (settimanale)"
],
[
"25",
"Instagram",
"Lex Fridman",
"@lexfridman",
"https://www.instagram.com/lexfridman/",
"EN/US",
"Tier 2 (Apify)",
"apify/instagram-scraper (settimanale)"
],
[
"26",
"Instagram",
"Tiffany Janzen (Tiff in Tech)",
"@tiffintech",
"https://www.instagram.com/tiffintech/",
"EN/US-CA",
"Tier 2 (Apify)",
"apify/instagram-scraper (settimanale)"
],
[
"27",
"Instagram",
"Matteo Massaroli",
"@metateoo",
"https://www.instagram.com/metateoo/",
"IT/IT",
"Tier 2 (Apify)",
"apify/instagram-scraper (settimanale)"
],
[
"28",
"Instagram",
"Marco Montemagno",
"@marcomontemagno",
"https://www.instagram.com/marcomontemagno/",
"IT/IT",
"Tier 2 (Apify)",
"apify/instagram-scraper (settimanale)"
],
[
"29",
"Instagram",
"Google DeepMind",
"@googledeepmind",
"https://www.instagram.com/googledeepmind/",
"EN/US-UK",
"Tier 2 (Apify)",
"apify/instagram-scraper (settimanale)"
],
[
"30",
"Instagram",
"Allie K. Miller",
"@alliekmiller",
"https://www.instagram.com/alliekmiller/",
"EN/US",
"Tier 2 (Apify)",
"apify/instagram-scraper (settimanale)"
],
[
"31",
"Instagram",
"Datapizza",
"@datapizza",
"https://www.instagram.com/datapizza/",
"IT/IT",
"Tier 2 (Apify)",
"apify/instagram-scraper (settimanale)"
],
[
"32",
"TikTok",
"Giulio Pirovano",
"@giuliopirovano",
"https://www.tiktok.com/@giuliopirovano",
"IT/IT",
"Tier 2 (Apify)",
"clockworks/tiktok-scraper (settimanale)"
],
[
"33",
"TikTok",
"Ingegneria Italia",
"@ingegneriaitalia",
"https://www.tiktok.com/@ingegneriaitalia",
"IT/IT",
"Tier 2 (Apify)",
"clockworks/tiktok-scraper (settimanale)"
],
[
"34",
"TikTok",
"Lex Fridman",
"@lexfridman",
"https://www.tiktok.com/@lexfridman",
"EN/US",
"Tier 2 (Apify)",
"clockworks/tiktok-scraper (settimanale)"
],
[
"35",
"TikTok",
"Tiffany Janzen (Tiff in Tech)",
"@tiffintech",
"https://www.tiktok.com/@tiffintech",
"EN/US-CA",
"Tier 2 (Apify)",
"clockworks/tiktok-scraper (settimanale)"
],
[
"36",
"TikTok",
"Jo Mendes",
"@nomadatoast",
"https://www.tiktok.com/@nomadatoast",
"EN/Global",
"Tier 2 (Apify)",
"clockworks/tiktok-scraper (settimanale)"
],
[
"37",
"TikTok",
"Matteo Massaroli",
"@metateoo",
"https://www.tiktok.com/@metateoo",
"IT/IT",
"Tier 2 (Apify)",
"clockworks/tiktok-scraper (settimanale)"
],
[
"38",
"TikTok",
"Sinead Bovell",
"@sineadbovell",
"https://www.tiktok.com/@sineadbovell",
"EN/US-CA",
"Tier 2 (Apify)",
"clockworks/tiktok-scraper (settimanale)"
],
[
"39",
"TikTok",
"Gabry — Marketing & IA",
"@gabrysolution",
"https://www.tiktok.com/@gabrysolution",
"IT/IT",
"Tier 2 (Apify)",
"clockworks/tiktok-scraper (settimanale)"
],
[
"40",
"TikTok",
"Allie K. Miller",
"@alliekmiller",
"https://www.tiktok.com/@alliekmiller",
"EN/US",
"Tier 2 (Apify)",
"clockworks/tiktok-scraper (settimanale)"
],
[
"41",
"TikTok",
"Marco Montemagno",
"@montemagno",
"https://www.tiktok.com/@montemagno",
"IT/IT",
"Tier 2 (Apify)",
"clockworks/tiktok-scraper (settimanale)"
],
[
"42",
"Facebook (Pubblico)",
"NVIDIA",
"Pagina ufficiale",
"Linkata da nvidia.com/en-us/contact/social/",
"EN/US",
"Tier 2 (Apify)",
"apify/facebook-posts-scraper (no login, sett.)"
],
[
"43",
"Facebook (Pubblico)",
"MIT Technology Review",
"Pagina ufficiale",
"Linkata da technologyreview.com",
"EN/US",
"Tier 2 (Apify)",
"apify/facebook-posts-scraper (engagement; RSS primario)"
],
[
"44",
"Facebook (Pubblico)",
"Pandaily",
"Pagina ufficiale",
"Linkata da pandaily.com (+ RSS pandaily.com/feed)",
"EN/CN",
"Tier 1 + Tier 2",
"RSS pandaily.com/feed + Apify FB posts"
],
[
"45",
"Facebook (Pubblico)",
"Wired Italia",
"Pagina ufficiale",
"Linkata da wired.it",
"IT/IT",
"Tier 2 (Apify)",
"apify/facebook-posts-scraper (engagement; RSS primario)"
],
[
"46",
"Facebook (Pubblico)",
"Microsoft Research",
"Pagina ufficiale",
"Linkata da microsoft.com/en-us/research/blog/",
"EN/US",
"Tier 2 (Apify)",
"apify/facebook-posts-scraper (no login, sett.)"
],
[
"47",
"Facebook (Pubblico)",
"OpenAI",
"openai.research",
"https://www.facebook.com/openai.research",
"EN/US",
"Tier 2 (Apify)",
"apify/facebook-posts-scraper (no login, sett.)"
],
[
"48",
"Facebook (Pubblico)",
"Artificial Intelligence & Deep Learning",
"Gruppo pubblico",
"Gruppo FB internazionale (solo se pubblico)",
"EN/Global",
"Tier 2 (Apify)",
"apify/facebook-groups-scraper (solo se pubblico)"
],
[
"49",
"Facebook (Pubblico)",
"DeepLearning.AI",
"DeepLearningAIHQ",
"https://www.facebook.com/DeepLearningAIHQ",
"EN/US",
"Tier 2 (Apify)",
"apify/facebook-posts-scraper (no login, sett.)"
],
[
"50",
"Facebook (Pubblico)",
"Yann LeCun",
"yann.lecun",
"https://www.facebook.com/yann.lecun",
"EN/US-FR",
"Tier 2 (Apify)",
"apify/facebook-posts-scraper (solo post pubblici)"
],
[
"51",
"Facebook (Pubblico)",
"Intelligenza Artificiale: AI e ChatGPT Italia",
"Gruppo pubblico IT",
"Gruppo pubblico FB Italia (45,6K membri)",
"IT/IT",
"Tier 2 (Apify)",
"apify/facebook-groups-scraper (no login, sett.)"
],
[
"52",
"Testate IT",
"Agenda Digitale",
"agendadigitale.eu",
"https://www.agendadigitale.eu/feed/",
"IT/IT",
"Tier 1 (Gratis)",
"RSS nativo + filtro keyword AI/IA"
],
[
"53",
"Testate IT",
"AI4Business",
"ai4business.it",
"https://www.ai4business.it/ (Codice RSS sezioni)",
"IT/IT",
"Tier 1 (Gratis)",
"RSS nativo portale"
],
[
"54",
"Testate IT",
"Wired Italia",
"wired.it",
"https://www.wired.it/feed/rss",
"IT/IT",
"Tier 1 (Gratis)",
"RSS nativo + filtro AI"
],
[
"55",
"Testate IT",
"Il Sole 24 Ore (Tecnologia)",
"ilsole24ore.com",
"https://www.ilsole24ore.com/rss/tecnologia.xml (+ economia-digitale.xml)",
"IT/IT",
"Tier 1 (Gratis)",
"Solo metadati RSS (titoli/abstract)"
],
[
"56",
"Testate IT",
"Hardware Upgrade",
"hwupgrade.it",
"https://feeds.hwupgrade.it/rss_news.xml",
"IT/IT",
"Tier 1 (Gratis)",
"RSS nativo + filtro AI/GPU/LLM"
],
[
"57",
"Testate USA",
"MIT Technology Review (AI)",
"technologyreview.com",
"https://www.technologyreview.com/topic/artificial-intelligence/feed/",
"EN/US",
"Tier 1 (Gratis)",
"RSS verticale AI attivo"
],
[
"58",
"Testate USA",
"Ars Technica (AI)",
"arstechnica.com",
"https://arstechnica.com/ai/feed/",
"EN/US",
"Tier 1 (Gratis)",
"RSS verticale AI attivo (estratti)"
],
[
"59",
"Testate USA",
"TechCrunch (AI)",
"techcrunch.com",
"https://techcrunch.com/category/artificial-intelligence/feed/",
"EN/US",
"Tier 1 (Gratis)",
"RSS verticale AI attivo"
],
[
"60",
"Testate USA",
"The Verge (AI)",
"theverge.com",
"https://www.theverge.com/rss/ai-artificial-intelligence/index.xml",
"EN/US",
"Tier 1 (Gratis)",
"RSS verticale AI attivo (estratti)"
],
[
"61",
"Testate USA",
"WIRED (AI)",
"wired.com",
"https://www.wired.com/feed/tag/ai/latest/rss",
"EN/US",
"Tier 1 (Gratis)",
"RSS verticale AI attivo"
],
[
"62",
"Testate Cina AI",
"QbitAI",
"qbitai.com",
"https://www.qbitai.com/feed",
"ZH/CN",
"Tier 1 (Gratis)",
"RSS nativo + trad. ZH -> IT (Claude Haiku 5.5)"
],
[
"63",
"Testate Cina AI",
"Jiqizhixin / Synced",
"syncedreview.com · jiqizhixin.com",
"https://syncedreview.com/feed · https://www.jiqizhixin.com/",
"ZH-EN/CN",
"Tier 1 + Tier 2",
"RSS EN Synced + Apify HTTP Crawler su jiqizhixin.com"
],
[
"64",
"Testate Cina AI",
"TechNode",
"technode.com",
"https://technode.com/category/news-feed/",
"EN/CN",
"Tier 2 (Apify)",
"Apify HTTP Crawler (basso costo) / Email-to-RSS"
],
[
"65",
"Testate Cina AI",
"South China Morning Post (SCMP)",
"scmp.com",
"https://www.scmp.com/rss/91/feed/",
"EN/HK-CN",
"Tier 1 (Gratis)",
"RSS ufficiale (metadati/triage geopolitico)"
],
[
"66",
"Testate Cina AI",
"Rest of World",
"restofworld.org",
"https://restofworld.org/feed/latest/",
"EN/Global-CN",
"Tier 1 (Gratis)",
"RSS nativo gratuito (no paywall)"
],
[
"67",
"Blog & Newsletter",
"Simon Willison's Weblog",
"simonwillison.net",
"https://simonwillison.net/atom/everything/",
"EN/US-UK",
"Tier 1 (Gratis)",
"Feed Atom nativo"
],
[
"68",
"Blog & Newsletter",
"One Useful Thing (Ethan Mollick)",
"oneusefulthing.org",
"https://www.oneusefulthing.org/feed",
"EN/US",
"Tier 1 (Gratis)",
"RSS nativo Substack"
],
[
"69",
"Blog & Newsletter",
"The Batch (Andrew Ng)",
"deeplearning.ai",
"https://www.deeplearning.ai/the-batch",
"EN/US",
"Tier 1 + Tier 2",
"Email-to-RSS (n8n) o Apify HTTP Crawler sett."
],
[
"70",
"Blog & Newsletter",
"Import AI (Jack Clark)",
"importai.substack.com",
"https://importai.substack.com/feed",
"EN/US",
"Tier 1 (Gratis)",
"RSS nativo Substack"
],
[
"71",
"Blog & Newsletter",
"Interconnects (Nathan Lambert)",
"interconnects.ai",
"https://interconnects.ai/feed",
"EN/US",
"Tier 1 (Gratis)",
"RSS nativo"
],
[
"72",
"Blog & Newsletter",
"Ahead of AI (Sebastian Raschka)",
"sebastianraschka.com",
"https://magazine.sebastianraschka.com/feed",
"EN/US",
"Tier 1 (Gratis)",
"RSS nativo"
],
[
"73",
"Blog & Newsletter",
"Latent Space & AINews",
"latent.space",
"https://www.latent.space/feed",
"EN/US",
"Tier 1 (Gratis)",
"RSS nativo"
],
[
"74",
"Blog & Newsletter",
"TLDR AI",
"tldr.tech",
"Mirror RSS Alan Turing (feeds/tldr-ai.xml) / bullrich.dev/tldr-rss/",
"EN/US",
"Tier 1 (Gratis)",
"Mirror RSS verificato / Email-to-RSS"
],
[
"75",
"Blog & Newsletter",
"The Rundown AI",
"therundown.ai",
"https://rss.beehiiv.com/feeds/2R3C6Bt5wj.xml",
"EN/US",
"Tier 1 (Gratis)",
"RSS Beehiiv full-text"
],
[
"76",
"Blog & Newsletter",
"Lil'Log (Lilian Weng)",
"lilianweng.github.io",
"https://lilianweng.github.io/index.xml",
"EN/US",
"Tier 1 (Gratis)",
"RSS nativo"
],
[
"77",
"Blog & Newsletter",
"Datapizza Blog (Commit)",
"datapizza.tech",
"https://datapizza.tech/it/blog/",
"IT/IT",
"Tier 2 (Apify)",
"Apify HTTP Crawler (settimanale)"
],
[
"78",
"Podcast",
"Dwarkesh Podcast",
"Dwarkesh Patel",
"https://api.substack.com/feed/podcast/69345.rss",
"EN/US",
"Tier 1 (Gratis)",
"RSS Substack + trascrizioni dwarkesh.com"
],
[
"79",
"Podcast",
"Latent Space: AI Engineer Podcast",
"swyx & A. Fanelli",
"https://api.substack.com/feed/podcast/1084089.rss (+ eng.xml)",
"EN/US",
"Tier 1 (Gratis)",
"RSS Podcast + youtube-transcript-api"
],
[
"80",
"Podcast",
"Hard Fork (NYT)",
"K. Roose & C. Newton",
"https://feeds.simplecast.com/6HKOhNgS",
"EN/US",
"Tier 1 (Gratis)",
"RSS Simplecast + trascrizione YT/Apple"
],
[
"81",
"Podcast",
"Lex Fridman Podcast",
"Lex Fridman",
"https://lexfridman.com/feed/podcast/",
"EN/US",
"Tier 1 (Gratis)",
"RSS + filtro AI + trascrizioni lexfridman.com"
],
[
"82",
"Podcast",
"Intelligenza Artificiale Spiegata Semplice",
"Viscanti & Fiore",
"https://www.spreaker.com/show/3326261/episodes/feed",
"IT/IT",
"Tier 1 (Gratis)",
"RSS Spreaker nativo"
],
[
"83",
"X / Twitter",
"OpenAI",
"@OpenAI",
"https://x.com/OpenAI",
"EN/US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"84",
"X / Twitter",
"Anthropic",
"@AnthropicAI",
"https://x.com/AnthropicAI",
"EN/US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"85",
"X / Twitter",
"Claude",
"@claudeai",
"https://x.com/claudeai",
"EN/US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"86",
"X / Twitter",
"Google DeepMind",
"@GoogleDeepMind",
"https://x.com/GoogleDeepMind",
"EN/US-UK",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"87",
"X / Twitter",
"Meta AI",
"@AIatMeta",
"https://x.com/AIatMeta",
"EN/US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"88",
"X / Twitter",
"xAI / SpaceXAI",
"@xai",
"https://x.com/xai",
"EN/US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"89",
"X / Twitter",
"DeepSeek",
"@deepseek_ai",
"https://x.com/deepseek_ai",
"EN-ZH/CN",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"90",
"X / Twitter",
"Qwen (Alibaba)",
"@alibaba_qwen",
"https://x.com/alibaba_qwen",
"EN-ZH/CN",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"91",
"X / Twitter",
"Kimi / Moonshot AI",
"@Kimi_Moonshot",
"https://x.com/Kimi_Moonshot",
"EN-ZH/CN",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"92",
"X / Twitter",
"MiniMax",
"@MiniMax_AI",
"https://x.com/MiniMax_AI",
"EN-ZH/CN",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"93",
"X / Twitter",
"Sam Altman",
"@sama",
"https://x.com/sama",
"EN/US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"94",
"X / Twitter",
"Dario Amodei",
"@darioamodei",
"https://x.com/darioamodei",
"EN/US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"95",
"X / Twitter",
"Demis Hassabis",
"@demishassabis",
"https://x.com/demishassabis",
"EN/UK-US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"96",
"X / Twitter",
"Clément Delangue (HF CEO)",
"@ClementDelangue",
"https://x.com/ClementDelangue",
"EN/US-EU",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"97",
"X / Twitter",
"Andrej Karpathy",
"@karpathy",
"https://x.com/karpathy",
"EN/US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"98",
"X / Twitter",
"Boris Cherny (Claude Code)",
"@bcherny",
"https://x.com/bcherny",
"EN/US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"99",
"X / Twitter",
"Logan Kilpatrick (Google)",
"@OfficialLoganK",
"https://x.com/OfficialLoganK",
"EN/US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"100",
"X / Twitter",
"Jeff Dean (Google Chief Scientist)",
"@JeffDean",
"https://x.com/JeffDean",
"EN/US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"101",
"X / Twitter",
"Jim Fan (NVIDIA Robotics)",
"@DrJimFan",
"https://x.com/DrJimFan",
"EN/US",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"102",
"X / Twitter",
"Simon Willison",
"@simonw",
"https://x.com/simonw",
"EN/US-UK",
"Tier 2 (Apify)",
"apidojo/tweet-scraper o Kaito T (batch 2x/sett.)"
],
[
"103",
"YouTube",
"3Blue1Brown",
"@3blue1brown",
"https://www.youtube.com/@3blue1brown",
"EN/US",
"Tier 1 (Gratis)",
"YouTube RSS + youtube-transcript-api"
],
[
"104",
"YouTube",
"Lex Fridman",
"@lexfridman",
"https://www.youtube.com/@lexfridman",
"EN/US",
"Tier 1 (Gratis)",
"YouTube RSS + filtro AI + trascrizioni"
],
[
"105",
"YouTube",
"Fireship",
"@Fireship",
"https://www.youtube.com/@Fireship",
"EN/US",
"Tier 1 (Gratis)",
"YouTube RSS + youtube-transcript-api"
],
[
"106",
"YouTube",
"Two Minute Papers",
"@TwoMinutePapers",
"https://www.youtube.com/@TwoMinutePapers",
"EN/EU-Global",
"Tier 1 (Gratis)",
"YouTube RSS + youtube-transcript-api"
],
[
"107",
"YouTube",
"Andrej Karpathy",
"@AndrejKarpathy",
"https://www.youtube.com/@AndrejKarpathy",
"EN/US",
"Tier 1 (Gratis)",
"YouTube RSS (alert su nuovi upload)"
],
[
"108",
"YouTube",
"Tina Huang",
"@TinaHuang1",
"https://www.youtube.com/@TinaHuang1",
"EN/US",
"Tier 1 (Gratis)",
"YouTube RSS + youtube-transcript-api"
],
[
"109",
"YouTube",
"Matt Wolfe",
"@mreflow",
"https://www.youtube.com/@mreflow",
"EN/US",
"Tier 1 (Gratis)",
"YouTube RSS + youtube-transcript-api"
],
[
"110",
"YouTube",
"Dwarkesh Patel",
"Dwarkesh Patel",
"Canale YT linkato da https://www.dwarkesh.com/",
"EN/US",
"Tier 1 (Gratis)",
"YouTube RSS + trascrizioni dwarkesh.com"
],
[
"111",
"YouTube",
"Matthew Berman",
"@matthew_berman",
"https://www.youtube.com/@matthew_berman",
"EN/US",
"Tier 1 (Gratis)",
"YouTube RSS + youtube-transcript-api"
],
[
"112",
"YouTube",
"AI Explained",
"@aiexplained-official",
"https://www.youtube.com/@aiexplained-official",
"EN/UK-Global",
"Tier 1 (Gratis)",
"YouTube RSS + youtube-transcript-api"
],
[
"113",
"YouTube",
"Marco Montemagno",
"@mmontemagno",
"https://www.youtube.com/@mmontemagno",
"IT/IT",
"Tier 1 (Gratis)",
"YouTube RSS + youtube-transcript-api"
],
[
"114",
"YouTube",
"Ciao Internet (Matteo Flora)",
"@MgpF · @CiaoInternet",
"https://www.youtube.com/@MgpF (+ /@CiaoInternet)",
"IT-EN/IT-EU",
"Tier 1 (Gratis)",
"YouTube RSS + youtube-transcript-api"
],
[
"115",
"YouTube",
"Raffaele Gaito",
"@raffaelegaito",
"https://www.youtube.com/@raffaelegaito",
"IT/IT",
"Tier 1 (Gratis)",
"YouTube RSS + youtube-transcript-api"
],
[
"116",
"YouTube",
"Datapizza",
"@datapizza",
"https://www.youtube.com/@datapizza",
"IT/IT",
"Tier 1 (Gratis)",
"YouTube RSS + youtube-transcript-api"
],
[
"117",
"Paper & Open Source",
"arXiv (cs.AI + CL + LG + CV)",
"arXiv RSS",
"https://rss.arxiv.org/rss/cs.AI+cs.CL+cs.LG+cs.CV",
"EN/Global",
"Tier 1 (Gratis)",
"RSS giornaliero + pre-filtro Python keyword/lab"
],
[
"118",
"Paper & Open Source",
"Hugging Face Daily Papers",
"HF Daily Papers",
"https://rsshub.app/huggingface/daily-papers (o takara-ai/papers-api)",
"EN/Global",
"Tier 1 (Gratis)",
"RSSHub / serverless API (filtro >=15 upvotes)"
],
[
"119",
"Paper & Open Source",
"GitHub Releases: Inference & Runtime",
"vllm · llama.cpp · ollama · transformers",
"github.com/{vllm-project/vllm, ggml-org/llama.cpp, ollama/ollama, huggingface/transformers}/releases.atom",
"EN/Global",
"Tier 1 (Gratis)",
"4 feed Atom nativi GitHub"
],
[
"120",
"Paper & Open Source",
"GitHub Releases: Agentic Coding & SDK",
"claude-code · codex · grok-build · openai-agents",
"github.com/{anthropics/claude-code, openai/codex, xai-org/grok-build, openai/openai-agents-python}/releases.atom",
"EN/US",
"Tier 1 (Gratis)",
"4 feed Atom nativi GitHub"
],
[
"121",
"Paper & Open Source",
"Hacker News (AI >=100 pt)",
"hnrss.org",
"https://hnrss.org/newest?q=AI&points=100",
"EN/Global",
"Tier 1 (Gratis)",
"RSS pre-filtrato >=100 punti"
],
[
"122",
"Substack Verticali",
"ChinAI Newsletter (Jeffrey Ding)",
"chinai",
"https://chinai.substack.com/feed",
"EN(ZH)/CN-US",
"Tier 1 (Gratis)",
"RSS nativo Substack (+ audio RSS)"
],
[
"123",
"Substack Verticali",
"ChinaTalk (Jordan Schneider)",
"chinatalk",
"https://chinatalk.substack.com/feed",
"EN/CN-US",
"Tier 1 (Gratis)",
"RSS nativo Substack"
],
[
"124",
"Substack Verticali",
"Interconnected (Kevin Xu)",
"interconnected.blog",
"https://interconnected.blog/ (RSS)",
"EN-ZH/US-Asia",
"Tier 1 (Gratis)",
"RSS nativo blog"
],
[
"125",
"Substack Verticali",
"Marcus on AI (Gary Marcus)",
"garymarcus",
"https://garymarcus.substack.com/feed",
"EN/US",
"Tier 1 (Gratis)",
"RSS nativo Substack"
],
[
"126",
"Reddit",
"r/MachineLearning",
"r/MachineLearning",
"https://www.reddit.com/r/MachineLearning/top/.rss?t=week",
"EN/Global",
"Tier 1 (Gratis)",
"Reddit OAuth API / RSS settimanale"
],
[
"127",
"Reddit",
"r/LocalLLaMA",
"r/LocalLLaMA",
"https://www.reddit.com/r/LocalLLaMA/top/.rss?t=week",
"EN/Global",
"Tier 1 (Gratis)",
"Reddit OAuth API / RSS settimanale"
],
[
"128",
"Reddit",
"r/ClaudeAI",
"r/ClaudeAI",
"https://www.reddit.com/r/ClaudeAI/top/.rss?t=week",
"EN/Global",
"Tier 1 (Gratis)",
"Reddit OAuth API / RSS settimanale"
],
[
"129",
"Reddit",
"r/OpenAI",
"r/OpenAI",
"https://www.reddit.com/r/OpenAI/top/.rss?t=week",
"EN/Global",
"Tier 1 (Gratis)",
"Reddit OAuth API / RSS settimanale"
],
[
"130",
"Reddit",
"r/AI_Agents",
"r/AI_Agents",
"https://www.reddit.com/r/AI_Agents/top/.rss?t=week",
"EN/Global",
"Tier 1 (Gratis)",
"Reddit OAuth API / RSS settimanale"
],
[
"131",
"Reddit",
"r/ItalyInformatica",
"r/ItalyInformatica",
"https://www.reddit.com/r/ItalyInformatica/top/.rss?t=week",
"IT/IT",
"Tier 1 (Gratis)",
"Reddit OAuth API / RSS + filtro AI"
],
[
"132",
"Telegram (Pubblico)",
"Datapizza Community",
"@datapizza",
"https://t.me/s/datapizza",
"IT/IT",
"Tier 1 (Gratis)",
"Parsing HTML pubblico t.me/s/"
],
[
"133",
"Telegram (Pubblico)",
"Wired Italia",
"@wireditalia",
"https://t.me/s/WiredItalia",
"IT/IT",
"Tier 1 (Gratis)",
"Parsing HTML pubblico t.me/s/"
],
[
"134",
"Telegram (Pubblico)",
"CSIRT Italia (ACN)",
"@CSIRT_italia",
"https://t.me/s/CSIRT_Italia",
"IT/IT",
"Tier 1 (Gratis)",
"Parsing HTML pubblico t.me/s/"
],
[
"135",
"Telegram (Pubblico)",
"Red Hot Cyber",
"@redhotcyber",
"https://t.me/s/redhotcyber",
"IT/IT",
"Tier 1 (Gratis)",
"Parsing HTML pubblico t.me/s/"
],
[
"136",
"Telegram (Pubblico)",
"AI News IT",
"@ArtificialIntelligenceAINews",
"https://t.me/s/ArtificialIntelligenceAINews",
"IT/IT",
"Tier 1 (Gratis)",
"Parsing HTML pubblico t.me/s/"
],
[
"137",
"Telegram (Pubblico)",
"Antonio Guadagno AI",
"@antonio_guadagno_ai",
"https://t.me/s/antonio_guadagno_ai",
"IT/IT",
"Tier 1 (Gratis)",
"Parsing HTML pubblico t.me/s/"
],
[
"138",
"X / Twitter",
"Elon Musk",
"@elonmusk",
"https://x.com/elonmusk",
"EN/US",
"Tier 2 (Apify)",
"Kaito via Apify, solo post sull'AI"
],
[
"139",
"X / Twitter",
"Mark Zuckerberg",
"@finkd",
"https://x.com/finkd",
"EN/US",
"Tier 2 (Apify)",
"Kaito via Apify, solo post sull'AI"
],
[
"140",
"X / Twitter",
"Jeff Bezos",
"@JeffBezos",
"https://x.com/JeffBezos",
"EN/US",
"Tier 2 (Apify)",
"Kaito via Apify, solo post sull'AI"
]
];
