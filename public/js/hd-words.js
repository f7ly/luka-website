/* LuKa HD in English. The page is written in Arabic; each of its sentences has its English here,
   and one without it stays as it is (a file's name, a number). */
(function (root) {
  'use strict';
  const EN = {
    // Welcome
    'ارفع مقطعك على أي منصة': 'Post your clip anywhere',
    'بأعلى جودة': 'in the best quality',
    'وين حاب ترفع مقطعك؟': 'Where are you posting it?',
    'تيك توك': 'TikTok',
    'انستا': 'Instagram',
    'بدون ضغط · حتى 4K': 'Original · up to 4K',
    'بوست · ريلز': 'Posts · Reels',
    'أو': 'or',
    'حاب تحمّل المقطع بجودته الأصلية؟': 'Want to download one in full quality?',
    'تحميل من تيك توك': 'Download from TikTok',
    'تحميل من سناب': 'Download from Snapchat',
    'تحميل من الانستا': 'Download from Instagram',
    'بدون علامة مائية · أعلى نسخة': 'No watermark · best version',
    'بدون علامة مائية HD · <b class="betaTag">Beta</b>': 'No watermark, HD · <b class="betaTag">Beta</b>',
    'منشورات وريلز HD · <b class="doneTag">تم التطوير</b>': 'Posts and Reels, HD · <b class="doneTag">Ready</b>',
    // iPhone's own copy
    'الآيفون حوّل المقطع قبل ما يوصلنا، وهذا مو الأصل. ارجع للألبوم واضغط <b>خيارات</b> ثم <b>الحالية</b>، واختره من جديد.': 'Your iPhone converted the clip before handing it over, so this isn’t the original. Go back to the album, tap <b>Options</b>, then <b>Current</b>, and pick it again.',
    'اختر الأصل': 'Pick the original',
    'كمّل بهذي النسخة': 'Go on with this copy',
    // Top
    'البداية': 'Start',
    'ارفع مقطعك على تيك توك': 'Post your clip on TikTok',
    'ارفع البوست على الانستا': 'Post it on Instagram',
    'أعلى دقة': 'max resolution',
    'أعلى دقة فيه': 'its maximum',
    'فريم': 'fps',
    'ضغط': 'compression',
    'صوت أصلي': 'sound kept',
    'مجاني': 'Free',
    'بدون حساب': 'no account',
    'تيك توك يعرض ملفك الأصلي<br>بدون ضغط، من جوالك وبثواني.': 'TikTok shows your original file,<br>uncompressed, from your phone, in seconds.',
    'انشر بوستك على الانستا<br>بأوضح صورة، من جوالك.': 'Post on Instagram<br>as sharp as it gets, from your phone.',
    'وين بترفع': 'Where you are posting',
    'جهازك': 'Your device',
    'تحدد تلقائياً: ': 'Detected: ',
    'اخترت: ': 'You picked: ',
    'آيفون / آيباد': 'iPhone / iPad',
    'أندرويد': 'Android',
    'كمبيوتر': 'Computer',
    ' — تقدر تغيّره': ' — you can change it',
    'اختر الفيديو': 'Choose a video',
    // Working on it
    'قبل': 'Before',
    'بعد': 'After',
    'المدة': 'Length',
    'الفريمات': 'Frames',
    'الدقة': 'Pixels',
    'الحجم': 'Size',
    'نقرأ المقطع…': 'Reading the clip…',
    'نحوّل المقطع… ': 'Converting the clip… ',
    'نجهّز المقطع… ': 'Preparing the clip… ',
    'خل الصفحة مفتوحة لين يخلص.': 'Keep this page open until it’s done.',
    'حوّلنا المقطع. السبب: ': 'We converted the clip. Why: ',
    'جاهز ✓ ارفعه زي ما هو.': 'Ready ✓ Upload it as it is.',
    'جاهز ✓ انشره بوست.': 'Ready ✓ Post it.',
    'جاهز ✓ احفظه وانشره بوست.': 'Ready ✓ Save it, then post it.',
    '1 · احفظ المقطع': '1 · Save the clip',
    '1 · حفظ في ألبوم الكاميرا': '1 · Save to Photos',
    'حفظ في الملفات': 'Save to Files',
    'انحفظ في الملفات ✓': 'Saved to Files ✓',
    'تم الحفظ ✓': 'Saved ✓',
    'تم الحفظ ✓ · لمقطع ثاني اختر «مقطع ثاني»': 'Saved ✓ · For another, tap “Another clip”',
    'انحذف المقطع · اختره مرة ثانية': 'The clip was cleared · choose it again',
    'ارفعه على تيك توك': 'Upload it to TikTok',
    'افتح الانستا': 'Open Instagram',
    'انسخ رابط صفحة الرفع': 'Copy the upload page’s link',
    'تم نسخ الرابط ✓': 'Link copied ✓',
    'انسخ الرابط:': 'Copy the link:',
    'مقطع ثاني': 'Another clip',
    'من القائمة اختر «حفظ الفيديو»': 'In the menu, choose “Save Video”',
    'من القائمة اختر «حفظ في الملفات»': 'In the menu, choose “Save to Files”',
    'ما انفتحت قائمة الحفظ، اضغط مرة ثانية': 'The menu didn’t open. Tap again',
    // Before and after
    'تفاصيل': 'Details',
    'الأصلي': 'Original',
    'النهائي': 'Final',
    'غير مكتوب': 'Not written',
    'لا يوجد': 'None',
    'SHA-256 للملف': 'SHA-256, file',
    'SHA-256 للصورة': 'SHA-256, picture',
    'SHA-256 للصوت': 'SHA-256, sound',
    // What went wrong
    'الملف هذا مو فيديو MP4 أو MOV.': 'This file isn’t an MP4 or MOV video.',
    'ما قدرنا نقرأ الملف. صدّره من جديد وجرّب.': 'We couldn’t read the file. Export it again and try.',
    'الجوال ما سمح نقرأ المقطع. اختره مرة ثانية من الألبوم.': 'Your phone didn’t let us read the clip. Choose it again from the album.',
    'الملف محفوظ بطريقة ما تمشي هنا. صدّره من جديد من الكاميرا أو CapCut.': 'The file is saved in a way that doesn’t work here. Export it again from the camera or CapCut.',
    'الملف كبير مرة.': 'The file is too big.',
    'ما لقينا فيديو داخل الملف.': 'There’s no video in this file.',
    'المقطع ما فيه صوت. حط له صوت (ولو خفيف) من CapCut وصدّره من جديد.': 'The clip has no sound. Add some in CapCut (even quiet) and export it again.',
    'نوع الصوت ما يمشي هنا. صدّره من CapCut أو من الكاميرا وجرّب.': 'This kind of sound doesn’t work here. Export it from CapCut or the camera and try.',
    'نوع الفيديو ما يمشي هنا. صدّره بصيغة HEVC أو H.264.': 'This kind of video doesn’t work here. Export it as HEVC or H.264.',
    'المتصفح هذا قديم وما يقدر يجهّز المقاطع. حدّث جوالك، وجرّب من سفاري أو كروم.': 'This browser is too old to prepare clips. Update your phone, and try Safari or Chrome.',
    'المتصفح هذا ما يقدر يقرأ نوع الفيديو. جرّب من سفاري، أو صدّره من CapCut بصيغة H.264.': 'This browser can’t read this kind of video. Try Safari, or export it from CapCut as H.264.',
    'صار خطأ وقت التجهيز. جرّب مرة ثانية، أو من متصفح ثاني.': 'Something went wrong while preparing it. Try again, or use another browser.',
    'ما قدرنا نحمّل أداة التجهيز. تأكد من النت وجرّب مرة ثانية.': 'The tool didn’t load. Check your connection and try again.',
    'هذي صورة. الأداة للمقاطع بس، اختر فيديو.': 'That’s a picture. This tool is for clips only, so choose a video.',
    'الملف ناقص من آخره، غالباً التحميل ما كمل. يمشي، بس آخر لحظة فيه ممكن تخرب. لو تقدر حمّله من جديد.': 'The end of the file is missing, most likely a download that didn’t finish. It works, but its last moment may be broken. Download it again if you can.',
    'صيغة الفيديو الأصلية مو H.264 ولا HEVC، فما تنرفع مثل ما هي.': 'the original isn’t H.264 or HEVC, so it can’t be uploaded as it is.',
    'Dolby Vision من نوع Profile 5، وهذا ألوانه تخرب في أي مشغّل ما يدعمه.': 'it’s Dolby Vision Profile 5, whose colors break in players that don’t support it.',
    'المقطع أكبر من 1080، والانستا يعرض 1080 كحد أعلى، فصغّرناه بجودة عالية بدل ما يصغّره هو.': 'it’s bigger than 1080, the most Instagram shows, so we made it smaller in high quality before Instagram does.',
    'الملف محفوظ بشكل ما ينقرأ مثل ما هو، فسوينا له نسخة سليمة.': 'the file is saved in a way that can’t be read as it is, so we made a sound copy.',
    // Steps
    'الطريقة من الكمبيوتر': 'How it works on a computer',
    'الطريقة من جوالك': 'How it works on your phone',
    'خمس خطوات بس': 'Just five steps',
    'تلقائي': 'Automatic',
    'صدّر 60 فريم': 'Export at 60 fps',
    'من الكاميرا مثل ما هو، أو من CapCut.': 'Straight from the camera, or from CapCut.',
    'اختر الفيديو هنا': 'Choose the video here',
    'اختر المقطع': 'Choose the clip',
    'جهّزه': 'We prepare it',
    'احفظه': 'Save it',
    'شغّل الجودة العالية': 'Turn on high quality',
    'انشره بوست': 'Post it',
    'يصير لحاله، وبثواني.': 'By itself, in seconds.',
    'أغلب المقاطع بثواني. اللي أكبر من 1080 ياخذ تقريباً طوله.': 'Seconds for most clips. One bigger than 1080 takes about its own length.',
    'من <b>ألبوم الكاميرا</b> أو <b>الملفات</b>، اللي يناسبك.': 'From <b>Photos</b> or <b>Files</b>, whichever you like.',
    'من <b>المعرض</b> أو <b>مدير الملفات</b>.': 'From the <b>gallery</b> or the <b>file manager</b>.',
    'من <b>مدير الملفات</b> أو المعرض.': 'From the <b>file manager</b> or the gallery.',
    'من تصفح ← <b>الملفات</b>، أو من الصور مباشرة.': 'From Browse → <b>Files</b>, or straight from Photos.',
    'اسحبه للمربع أو اضغط واختره.': 'Drop it on the box, or click and choose it.',
    'اختر <b>حفظ في الملفات</b>.': 'Choose <b>Save to Files</b>.',
    'اختر <b>حفظ الفيديو</b> أو <b>حفظ في الملفات</b>.': 'Choose <b>Save Video</b> or <b>Save to Files</b>.',
    'ينحفظ في <b>التنزيلات</b>.': 'It goes to <b>Downloads</b>.',
    'زر «ارفعه على تيك توك» يفتح صفحة الرفع. اختر الملف، خلّ الخصوصية <b>«الجميع»</b>، وانشره زي ما هو. لا تضيف صوت ولا تقص من تيك توك، أي تعديل هناك يرجّع الضغط.': '“Upload it to TikTok” opens the upload page. Choose the file, set who can watch to <b>Everyone</b>, and post it as it is. Don’t add a sound or trim it on TikTok: any edit there brings the compression back.',
    'افتح موقع تيك توك في كروم واختر <b>«موقع سطح المكتب»</b>، وارفع الملف. خلّ الخصوصية «الجميع»، ولا تضيف صوت ولا تقص من تيك توك.': 'Open TikTok’s website in Chrome, choose <b>Desktop site</b>, and upload the file. Set who can watch to Everyone, and don’t add a sound or trim it on TikTok.',
    'من <b>TikTok Studio</b> في المتصفح. خلّ الخصوصية «الجميع»، ولا تضيف صوت ولا تقص من تيك توك.': 'From <b>TikTok Studio</b> in the browser. Set who can watch to Everyone, and don’t add a sound or trim it on TikTok.',
    'في الانستا: الإعدادات ← <b>جودة الوسائط</b> ← شغّل <b>«رفع بأعلى جودة»</b>. مرة وحدة بس.': 'In Instagram: Settings → <b>Media quality</b> → turn on <b>Upload at highest quality</b>. Only once.',
    'في الانستا: الإعدادات ← <b>جودة الوسائط</b> ← شغّل <b>«رفع بأعلى جودة»</b>.': 'In Instagram: Settings → <b>Media quality</b> → turn on <b>Upload at highest quality</b>.',
    'من الانستا، وأنت على <b>واي فاي</b>. لا تقصه ولا تحط عليه فلتر هناك.': 'From Instagram, on <b>Wi-Fi</b>. Don’t trim it or add a filter there.',
    'من <b>instagram.com</b> في المتصفح، واضغط <b>إنشاء</b>.': 'On <b>instagram.com</b> in the browser, press <b>Create</b>.',
    'اختر الملف وانشره زي ما هو، لا تقصه ولا تحط عليه فلتر هناك.': 'Choose the file and post it as it is. Don’t trim it or add a filter there.',
    // Questions
    'مقطعي 60 فريم، ليش يطلع 30؟': 'My clip is 60 fps. Why does it say 30?',
    'الآيفون أحياناً يعطي المواقع نسخة أخف من ألبوم الكاميرا. بعد ما تختار المقطع شف عدد الفريمات تحته، ولو طلع 30 ارجع للألبوم من هنا واضغط «خيارات» ← «الحالية». وإذا كان من CapCut، تأكد إنك مصدّره على 60.': 'iPhones sometimes give websites a lighter copy from Photos. After choosing the clip, look at its frames; if it says 30, open the album from here again and tap Options → Current. If it’s from CapCut, make sure you exported it at 60.',
    'هل ينحفظ الـ HDR؟': 'Does HDR stay?',
    'إيه، المقطع يمر بأصله: HEVC و10-bit وDolby Vision ما ينلمسون. بس الآيفون ممكن يعطي المواقع نسخة محوّلة من ألبوم الكاميرا. أول مرة تفتح الألبوم من هنا اضغط «خيارات» واختر الصيغة «الحالية» (في iOS 26 تلقاها تحت ••• وفي iOS 17 و18 زر الإعدادات الصغير). وشكل الـ HDR بعد النشر يرجع للتطبيق نفسه.': 'Yes, the clip goes through as it is: HEVC, 10-bit and Dolby Vision aren’t touched. But an iPhone may give websites a converted copy from Photos. The first time you open the album from here, tap Options and choose the Current format (under ••• on iOS 26, the small settings button on iOS 17 and 18). How HDR looks once posted is up to the app itself.',
    'وين يروح المقطع؟': 'Where does my clip go?',
    'ما يروح مكان. يتجهز داخل جوالك وما ينرسل لأحد، وعشان كذا يخلص بسرعة.': 'Nowhere. It’s prepared inside your phone and sent to nobody, which is why it’s so quick.',
    'كم سعرها؟': 'What does it cost?',
    'ولا شي. ما تحتاج حساب، وجهّز كل اللي تبيه.': 'Nothing. No account needed, and as many clips as you like.',
    'ليش أرفعه من موقع تيك توك مو التطبيق؟': 'Why upload from TikTok’s website and not the app?',
    'التطبيق يضغط المقطع قبل ما يرفعه، فيروح كل اللي سويناه. الموقع يرفع الملف زي ما هو.': 'The app compresses the clip before uploading it, and all of this is lost. The website uploads the file as it is.',
    'تطبيقي LuKaWaves': 'My app, LuKaWaves',
    'LuKa HD — ارفع مقطعك على تيك توك بأعلى جودة': 'LuKa HD — post your clip on TikTok in the best quality'
  };
  const html = document.documentElement;
  const said = new Map(); // element → [what it says in Arabic, is it markup]
  const plain = (s) => String(s).replace(/\u200f/g, '');
  const tr = (s) => (html.lang === 'en' && EN[plain(s)]) || s;
  const show = (el, [v, rich]) => { const s = typeof v === 'function' ? v() : tr(v); if (rich) el.innerHTML = s; else el.textContent = s; };
  /** Writes it in the language of the page, and again when that changes. `v`: the Arabic, or what gives the whole line. */
  function say(el, v, rich) { said.set(el, [v, !!rich]); show(el, [v, !!rich]); return el; }
  /** Everything already written in the page. */
  function begin(root) {
    root.querySelectorAll('*').forEach((el) => {
      if (el.closest('script, style') || said.has(el.parentElement)) return;
      if ([...el.childNodes].some((n) => n.nodeType === 3 && /[\u0621-\u064a]/.test(n.data))) said.set(el, [el.innerHTML, true]);
      const name = el.getAttribute('aria-label'); if (name && EN[name]) el.dataset.name = name;
    });
    const title = document.title; begin.title = title;
  }
  function turn(lang) {
    html.lang = lang; html.dir = lang === 'en' ? 'ltr' : 'rtl';
    for (const el of said.keys()) if (!el.isConnected) said.delete(el);
    said.forEach((what, el) => show(el, what));
    document.querySelectorAll('[data-name]').forEach((el) => el.setAttribute('aria-label', tr(el.dataset.name)));
    document.title = tr(begin.title);
  }
  root.LukaWords = { EN, tr, say, begin, turn };
})(window);
