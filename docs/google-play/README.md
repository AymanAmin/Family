# نشر «صلة القرابة» في Google Play

التطبيق (`android/`) يعرض الموقع نفسه ملء الشاشة بطريقة Trusted Web Activity. نشر الموقع يحدّث التطبيق دون رفع نسخة جديدة. ارفع نسخة جديدة فقط إذا تغير مجلد `android`، وزد `versionCode` قبلها.

## 1. مفتاح الرفع (مرة واحدة، على جهازك)

```
keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 upload.jks > upload.txt
```

احفظ `upload.jks` وكلمة مروره في مكان آمن خارج GitHub. لا تضفهما إلى المستودع. ثم أضف في مستودع Family من Settings ← Secrets and variables ← Actions:

| الاسم | القيمة |
| --- | --- |
| `SILA_UPLOAD_KEYSTORE_BASE64` | محتوى `upload.txt` |
| `SILA_UPLOAD_STORE_PASSWORD` | كلمة مرور الملف |
| `SILA_UPLOAD_KEY_ALIAS` | `upload` |
| `SILA_UPLOAD_KEY_PASSWORD` | كلمة مرور المفتاح |

في ويندوز استبدل السطر الثاني بـ `certutil -encodehex -f upload.jks upload.txt 0x40000001`.

## 2. ملف الرفع

Actions ← Build Android app ← Run workflow. نزّل `Sila-Android`، وفيه `app-release.aab` للمتجر و`app-debug.apk` للتجربة على جهازك.

## 3. التحقق من الموقع

بعد أول رفع: Play Console ← App integrity ← App signing ← انسخ SHA-256 من «App signing key certificate». ضعه في `assetlinks.json` وانشره في مستودع `AymanAmin.github.io` على المسار `.well-known/assetlinks.json`، ومعه ملف فارغ باسم `.nojekyll` في الأصل. يجب أن يفتح على:

`https://aymanamin.github.io/.well-known/assetlinks.json`

قبل ذلك يظهر شريط عنوان المتصفح أعلى التطبيق، ولا تصل الإشعارات باسم التطبيق.

## 4. بيانات المتجر

- الاسم: صلة القرابة
- الوصف القصير: سجل أهل البلد: ابحث عن أهلك، واعرف صلة القرابة، وتابع الأخبار والذكريات.
- الفئة: Social. يحتوي إعلانات: لا. الفئة العمرية المستهدفة: 18 فأكثر.
- الخصوصية: https://aymanamin.github.io/Family/legal/privacy.html
- حذف الحساب: https://aymanamin.github.io/Family/legal/delete-account.html
- الشروط: https://aymanamin.github.io/Family/legal/terms.html
- App access: أعط المراجعين حساب عضو تجريبيًا، لأن الإضافة تحتاج إلى دخول.

الوصف الكامل:

> صلة القرابة سجل يبنيه أهل البلد لأهلهم.
>
> ابحث عن اسمك وأسرتك، وشاهد شجرة النسب، واعرف كيف يقربك أي شخص. تابع أخبار الزواج والمواليد والعزاء، واحفظ حكايات الكبار مكتوبة أو مصورة أو بأصواتهم.
>
> البحث متاح بلا حساب. تحتاج إلى حساب لتضيف، وتراجع الإدارة إضافات الأعضاء قبل نشرها.

## 5. نموذج Data safety

تُجمع البيانات: نعم. مشفرة أثناء النقل: نعم. يمكن طلب حذفها: نعم.

| النوع | الغرض | إلزامي |
| --- | --- | --- |
| الاسم والبريد ومعرّف المستخدم | إدارة الحساب ووظائف التطبيق | لمن ينشئ حسابًا |
| الصور والتسجيل الصوتي | وظائف التطبيق | اختياري |
| محتوى آخر من المستخدم، ومعلومات شخصية أخرى (الميلاد والقرابة) | وظائف التطبيق | اختياري |
| نشاط التطبيق، ومعرّف عشوائي للمتصفح | إحصاءات | نعم |

راجع الإجابات بنفسك قبل الإرسال، فأنت المسؤول عنها أمام Google.

## 6. الاختبار

حساب المطور الشخصي المنشأ بعد 13 نوفمبر 2023 يحتاج إلى اختبار مغلق فيه 12 شخصًا على الأقل لمدة 14 يومًا متصلة قبل طلب النشر العام.
