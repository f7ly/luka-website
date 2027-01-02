// The words of the Privacy Policy and the Terms of Service: the app's page (app/legal.tsx) and the public
// pages (src/worker/legal-pages.js) both read them from here.
export type Doc = { title: string; updated: string; parts: [string, string][] };

export const DOCS: Record<'privacy' | 'terms', Record<'en' | 'ar', Doc>> = {
  privacy: {
    en: {
      title: 'Privacy Policy', updated: 'Last updated: December 28, 2026',
      parts: [
        ['What we collect', 'Your account details (email, name, username, photo, bio and links; if you use Google, Telegram or Discord to sign in, the name, username, email, photo and account number it gives us; if you use your phone number, the number); the country your account was created in (shown on your account’s page); what you post (waves, photos, captions, comments, messages and playlists); and how you use LuKaWaves (when you open and leave the app, kept for 90 days; what you play, watch, search for, like, save and follow), so we can run the app and suggest music and waves you may like.'],
        ['How we use it', 'To sign you in (with a phone number, we send you a code on WhatsApp, and tell you there when we reply to your ticket), show your profile and posts to the people you choose, deliver messages, send the notifications you turn on, keep the app safe (spam, reports and blocked accounts) and improve recommendations. We do not sell your personal information.'],
        ['Who can see what', 'Your settings decide it: a private account, who can watch each wave (everyone, followers, close friends or only you), who can comment, mention or message you, your following list, your liked waves and viewer history. Your phone number and email are never shown to other users; only LuKaWaves’ own administrators can see them, with when you open and leave the app, the devices you signed in from and what you do in it (what you play, follow, like and comment), to run your account, help you and keep the app safe.'],
        ['Where it is kept', 'Your data is stored with our service providers (Supabase for the database and files, Cloudflare for serving the app), who keep it for us and may not use it for anything else. If you use your phone number, it is given to WhatsApp (Meta) to deliver the code or the alert. A record of each code sent (the number, when, and whether it arrived) is deleted after about two days. Messages people send to our WhatsApp number are not kept.'],
        ['If you ask to be verified', 'We take links to your accounts on other sites and a photo of the front of your ID, only to make sure the account is yours and that you are 18 or older. You can cover the ID number before sending: the covering becomes part of the photo on your phone, and the uncovered one is never sent. The photo is kept in a closed place with its location details removed, only the owner of LuKaWaves can open it, every opening is recorded, and it is not given to any other service. It is deleted as soon as your request is accepted or declined, when you withdraw it or delete your account, and after 14 days at most. We don’t keep your ID number, the name on your ID, your date of birth from it, or any text read from it. What stays with your account until you delete it: your links, the date and result of the request, and whether we confirmed your age (yes or no). We check your links with the sites they belong to.'],
        ['Your choices', 'You can edit your profile, change your privacy settings, add, change or remove your phone number in Settings and privacy → Security, delete waves (they stay in Recently deleted for 30 days), download a copy of your data, sign out of other devices, and delete your account from Settings and privacy → Account.'],
        ['Children', 'LuKaWaves is not meant for children under 13, and we do not knowingly collect their information.'],
        ['Contact', 'Questions about your privacy: open a ticket in Settings and privacy → Help Center.'],
      ],
    },
    ar: {
      title: 'سياسة الخصوصية', updated: 'آخر تحديث: 28 ديسمبر 2026',
      parts: [
        ['وش نجمع', 'بيانات حسابك (الإيميل، الاسم، اسم المستخدم، الصورة، النبذة والروابط، وإذا دخلت بـ Google أو Telegram أو Discord: الاسم واسم المستخدم والإيميل والصورة ورقم الحساب اللي يعطونا إياها، وإذا دخلت برقم جوالك: الرقم)، والدولة اللي انشئ فيها حسابك (تطلع بصفحة حسابك)، واللي تنشره (الموجات، الصور، الوصف، التعليقات، الرسائل والقوائم)، وطريقة استخدامك لـ LuKaWaves (متى تدخل التطبيق وتخرج ونحفظها 90 يوم، ووش تسمع وتشوف وتبحث عنه وتعجبك وتحفظ وتتابع)، عشان نشغّل التطبيق ونقترح لك أغاني وموجات تناسبك.'],
        ['ليش نستخدمها', 'عشان تسجّل دخولك (وإذا كان برقم الجوال نرسل لك كود على واتساب، وننبهك فيه إذا رددنا على تذكرتك)، ونعرض بروفايلك ومنشوراتك للي تختارهم، ونوصّل رسائلك، ونرسل الإشعارات اللي تفعّلها، ونحمي التطبيق (السبام والبلاغات والحظر)، ونحسّن الاقتراحات. ما نبيع بياناتك الشخصية.'],
        ['مين يشوف وش', 'إعداداتك هي اللي تحدد: الحساب الخاص، مين يشوف كل موجة (الكل، المتابعين، المقربين، أو أنت بس)، مين يعلّق ويمنشنك ويراسلك، قائمة اللي تتابعهم، الموجات اللي عجبتك، وسجل المشاهدين. رقم جوالك وإيميلك ما يظهرون للمستخدمين الثانين؛ تشوفهم إدارة LuKaWaves بس، مع وقت دخولك التطبيق وخروجك، والأجهزة اللي دخلت منها، ونشاطك فيه (وش تسمع وتتابع ويعجبك وتعلّق عليه)، عشان تدير حسابك وتساعدك وتحمي التطبيق.'],
        ['وين تنحفظ', 'بياناتك محفوظة عند مزوّدي الخدمة اللي نتعامل معهم (Supabase لقاعدة البيانات والملفات، وCloudflare لتشغيل التطبيق)، يحفظونها لنا وما يستخدمونها لشي ثاني. إذا استخدمت رقم جوالك، ينعطى لواتساب (Meta) عشان يوصّل لك الكود أو التنبيه. وسجل كل كود انرسل (الرقم ووقته ووصل أو لا) ينحذف بعد يومين تقريبًا. والرسايل اللي يرسلها الناس لرقمنا على واتساب ما نحفظها.'],
        ['إذا طلبت التوثيق', 'ناخذ روابط حساباتك في المواقع الثانية وصورة الوجه الأمامي من هويتك، عشان نتأكد إن الحساب لك وإن عمرك 18 أو أكثر، وبس. تقدر تغطي رقم الهوية قبل الإرسال: التغطية تندمج في الصورة على جوالك، والصورة بدون تغطية ما تنرسل أبداً. الصورة تنحفظ في مكان مقفل بعد ما نشيل منها بيانات الموقع، وما يفتحها إلا مالك LuKaWaves، وكل فتحة تنسجل، وما تنعطى لأي خدمة ثانية. وتنحذف أول ما ينقبل طلبك أو ينرفض، أو إذا سحبته أو حذفت حسابك، وبعد 14 يوم بالكثير. ما نحفظ رقم هويتك ولا الاسم اللي عليها ولا تاريخ ميلادك منها ولا أي نص انقرأ منها. اللي يبقى مع حسابك لين تحذفه: روابطك، وتاريخ الطلب ونتيجته، وهل تأكدنا من عمرك (نعم أو لا). ونتأكد من روابطك عند المواقع نفسها.'],
        ['اختياراتك', 'تقدر تعدّل بروفايلك، وتغيّر إعدادات الخصوصية، وتضيف رقم جوالك وتغيّره وتحذفه من الإعدادات والخصوصية ← الأمان، وتحذف موجاتك (تبقى في المحذوفة مؤخرًا 30 يوم)، وتحمّل نسخة من بياناتك، وتطلع من الأجهزة الثانية، وتحذف حسابك من الإعدادات والخصوصية ← الحساب.'],
        ['الأطفال', 'LuKaWaves مو موجّه للأطفال تحت 13 سنة، وما نجمع بياناتهم عن قصد.'],
        ['تواصل معنا', 'لأي سؤال عن خصوصيتك: افتح تذكرة من الإعدادات والخصوصية ← مركز المساعدة.'],
      ],
    },
  },
  terms: {
    en: {
      title: 'Terms of Service', updated: 'Last updated: January 2, 2027',
      parts: [
        ['Using LuKaWaves', 'By using LuKaWaves you agree to these terms. You need to be at least 13, give true details when you sign up, and keep your password safe. You are responsible for what happens on your account.'],
        ['Your content', 'You keep the rights to what you post. You give LuKaWaves permission to store, show and share it inside the app as your settings allow, so the app can work. Only post what you have the right to post.'],
        ['Music and sounds', 'Using a sound in a wave does not give you rights to the song outside the app.'],
        ['Rights of artists and companies', 'All rights to recordings, lyrics, compositions, artwork, names and logos belong to their artists, record companies and other owners. They are not ours, and nobody may copy or reuse them without permission from their owner. If something here uses your work without permission, send a copyright request from Settings and privacy, or at lukahere.com/copyright.html, and we take it down once it is reviewed.'],
        ['Not allowed', 'Spam, harassment, hate, violence, sexual content involving minors, impersonation, scams, or anything illegal. We may remove content or limit accounts that break these rules, and you can report anything from the … menu.'],
        ['Changes and ending', 'We may change the app or these terms; we will show the date of the latest version here. You can stop using LuKaWaves and delete your account at any time.'],
        ['Contact', 'Questions: open a ticket in Settings and privacy → Help Center.'],
      ],
    },
    ar: {
      title: 'شروط الاستخدام', updated: 'آخر تحديث: 2 يناير 2027',
      parts: [
        ['استخدام LuKaWaves', 'باستخدامك لـ LuKaWaves توافق على هذي الشروط. لازم يكون عمرك 13 سنة أو أكثر، وتعطي بيانات صحيحة وقت التسجيل، وتحافظ على كلمة مرورك. وأنت مسؤول عن اللي يصير في حسابك.'],
        ['محتواك', 'حقوق اللي تنشره تبقى لك. وتعطي LuKaWaves إذن يحفظه ويعرضه ويشاركه داخل التطبيق حسب إعداداتك، عشان يشتغل التطبيق. لا تنشر إلا اللي لك حق تنشره.'],
        ['الأغاني والأصوات', 'استخدامك لصوت في موجة ما يعطيك حقوق الأغنية برا التطبيق.'],
        ['حقوق الفنانين والشركات', 'جميع حقوق التسجيلات والكلمات والألحان والأغلفة والأسماء والشعارات محفوظة لفنانينها وشركات الإنتاج وأصحابها. ما نملكها، وما يجوز لأحد ينسخها أو يعيد استخدامها بدون إذن صاحبها. وإذا فيه شي هنا يستخدم عملك بدون إذنك، أرسل بلاغ حقوق النشر من الإعدادات والخصوصية أو من lukahere.com/copyright.html، ونشيله بعد المراجعة.'],
        ['الممنوع', 'السبام، التحرش، الكراهية، العنف، أي محتوى جنسي فيه قاصرين، انتحال الشخصية، النصب، أو أي شي مخالف للنظام. ممكن نحذف المحتوى أو نقيّد الحسابات اللي تخالف، وتقدر تبلّغ عن أي شي من قائمة "…".'],
        ['التغييرات والإنهاء', 'ممكن نغيّر التطبيق أو هذي الشروط، وبيطلع تاريخ آخر نسخة هنا. وتقدر توقف استخدام LuKaWaves وتحذف حسابك متى ما بغيت.'],
        ['تواصل معنا', 'لأي سؤال: افتح تذكرة من الإعدادات والخصوصية ← مركز المساعدة.'],
      ],
    },
  },
};
