// Privacy Policy and Terms of Service, shown in the app (Settings and privacy → Support & About).
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, T } from '../components/ui';
import { useSettings } from '../lib/settings';

type Doc = { title: string; updated: string; parts: [string, string][] };

const DOCS: Record<'privacy' | 'terms', Record<'en' | 'ar', Doc>> = {
  privacy: {
    en: {
      title: 'Privacy Policy', updated: 'Last updated: December 25, 2026',
      parts: [
        ['What we collect', 'Your account details (email, name, username, photo, bio and links; if you use Google, Telegram or Discord to sign in, the name, username, email, photo and account number it gives us); the country your account was created in (shown on your account’s page); what you post (waves, photos, captions, comments, messages and playlists); and how you use LuKaWaves (what you play, watch, search for, like, save and follow), so we can run the app and suggest music and waves you may like.'],
        ['How we use it', 'To sign you in, show your profile and posts to the people you choose, deliver messages, send the notifications you turn on, keep the app safe (spam, reports and blocked accounts) and improve recommendations. We do not sell your personal information.'],
        ['Who can see what', 'Your settings decide it: a private account, who can watch each wave (everyone, followers, close friends or only you), who can comment, mention or message you, your following list, your liked waves and viewer history.'],
        ['Where it is kept', 'Your data is stored with our service providers (Supabase for the database and files, Cloudflare for serving the app), who keep it for us and may not use it for anything else.'],
        ['Your choices', 'You can edit your profile, change your privacy settings, delete waves (they stay in Recently deleted for 30 days), download a copy of your data, sign out of other devices, and delete your account from Settings and privacy → Account.'],
        ['Children', 'LuKaWaves is not meant for children under 13, and we do not knowingly collect their information.'],
        ['Contact', 'Questions about your privacy: open a ticket in Settings and privacy → Help Center.'],
      ],
    },
    ar: {
      title: 'سياسة الخصوصية', updated: 'آخر تحديث: 25 ديسمبر 2026',
      parts: [
        ['وش نجمع', 'بيانات حسابك (الإيميل، الاسم، اسم المستخدم، الصورة، النبذة والروابط، وإذا دخلت بـ Google أو Telegram أو Discord: الاسم واسم المستخدم والإيميل والصورة ورقم الحساب اللي يعطونا إياها)، والدولة اللي انشئ فيها حسابك (تطلع بصفحة حسابك)، واللي تنشره (الموجات، الصور، الوصف، التعليقات، الرسائل والقوائم)، وطريقة استخدامك لـ LuKaWaves (وش تسمع وتشوف وتبحث عنه وتعجبك وتحفظ وتتابع)، عشان نشغّل التطبيق ونقترح لك أغاني وموجات تناسبك.'],
        ['ليش نستخدمها', 'عشان تسجّل دخولك، ونعرض بروفايلك ومنشوراتك للي تختارهم، ونوصّل رسائلك، ونرسل الإشعارات اللي تفعّلها، ونحمي التطبيق (السبام والبلاغات والحظر)، ونحسّن الاقتراحات. ما نبيع بياناتك الشخصية.'],
        ['مين يشوف وش', 'إعداداتك هي اللي تحدد: الحساب الخاص، مين يشوف كل موجة (الكل، المتابعين، المقربين، أو أنت بس)، مين يعلّق ويمنشنك ويراسلك، قائمة اللي تتابعهم، الموجات اللي عجبتك، وسجل المشاهدين.'],
        ['وين تنحفظ', 'بياناتك محفوظة عند مزوّدي الخدمة اللي نتعامل معهم (Supabase لقاعدة البيانات والملفات، وCloudflare لتشغيل التطبيق)، يحفظونها لنا وما يستخدمونها لشي ثاني.'],
        ['اختياراتك', 'تقدر تعدّل بروفايلك، وتغيّر إعدادات الخصوصية، وتحذف موجاتك (تبقى في المحذوفة مؤخرًا 30 يوم)، وتحمّل نسخة من بياناتك، وتطلع من الأجهزة الثانية، وتحذف حسابك من الإعدادات والخصوصية ← الحساب.'],
        ['الأطفال', 'LuKaWaves مو موجّه للأطفال تحت 13 سنة، وما نجمع بياناتهم عن قصد.'],
        ['تواصل معنا', 'لأي سؤال عن خصوصيتك: افتح تذكرة من الإعدادات والخصوصية ← مركز المساعدة.'],
      ],
    },
  },
  terms: {
    en: {
      title: 'Terms of Service', updated: 'Last updated: December 9, 2026',
      parts: [
        ['Using LuKaWaves', 'By using LuKaWaves you agree to these terms. You need to be at least 13, give true details when you sign up, and keep your password safe. You are responsible for what happens on your account.'],
        ['Your content', 'You keep the rights to what you post. You give LuKaWaves permission to store, show and share it inside the app as your settings allow, so the app can work. Only post what you have the right to post.'],
        ['Music and sounds', 'Trdds and sounds in LuKaWaves are shared by their artists. Using a sound in a wave does not give you rights to the song outside the app.'],
        ['Not allowed', 'Spam, harassment, hate, violence, sexual content involving minors, impersonation, scams, or anything illegal. We may remove content or limit accounts that break these rules, and you can report anything from the … menu.'],
        ['Changes and ending', 'We may change the app or these terms; we will show the date of the latest version here. You can stop using LuKaWaves and delete your account at any time.'],
        ['Contact', 'Questions: open a ticket in Settings and privacy → Help Center.'],
      ],
    },
    ar: {
      title: 'شروط الاستخدام', updated: 'آخر تحديث: 9 ديسمبر 2026',
      parts: [
        ['استخدام LuKaWaves', 'باستخدامك لـ LuKaWaves توافق على هذي الشروط. لازم يكون عمرك 13 سنة أو أكثر، وتعطي بيانات صحيحة وقت التسجيل، وتحافظ على كلمة مرورك. وأنت مسؤول عن اللي يصير في حسابك.'],
        ['محتواك', 'حقوق اللي تنشره تبقى لك. وتعطي LuKaWaves إذن يحفظه ويعرضه ويشاركه داخل التطبيق حسب إعداداتك، عشان يشتغل التطبيق. لا تنشر إلا اللي لك حق تنشره.'],
        ['الأغاني والأصوات', 'الترددات والأصوات في LuKaWaves ينشرها فنانينها. استخدامك لصوت في موجة ما يعطيك حقوق الأغنية برا التطبيق.'],
        ['الممنوع', 'السبام، التحرش، الكراهية، العنف، أي محتوى جنسي فيه قاصرين، انتحال الشخصية، النصب، أو أي شي مخالف للنظام. ممكن نحذف المحتوى أو نقيّد الحسابات اللي تخالف، وتقدر تبلّغ عن أي شي من قائمة "…".'],
        ['التغييرات والإنهاء', 'ممكن نغيّر التطبيق أو هذي الشروط، وبيطلع تاريخ آخر نسخة هنا. وتقدر توقف استخدام LuKaWaves وتحذف حسابك متى ما بغيت.'],
        ['تواصل معنا', 'لأي سؤال: افتح تذكرة من الإعدادات والخصوصية ← مركز المساعدة.'],
      ],
    },
  },
};

export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const { colors, lang, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const d = DOCS[doc === 'terms' ? 'terms' : 'privacy'][lang === 'ar' ? 'ar' : 'en'];
  const align = rtl ? 'right' as const : 'left' as const;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', height: insets.top + 50 }}>
        <Press onPress={() => router.back()} hitSlop={10} style={{ width: 44 }}><Icon name="chevron-back" size={28} flip /></Press>
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{d.title}</T>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: insets.bottom + 40 }}>
        <T muted size={13} style={{ textAlign: align }}>{d.updated}</T>
        {d.parts.map(([h, p]) => (
          <View key={h} style={{ gap: 6 }}>
            <T weight="bold" size={17} style={{ textAlign: align }}>{h}</T>
            <T size={15} style={{ textAlign: align, lineHeight: 23 }}>{p}</T>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
