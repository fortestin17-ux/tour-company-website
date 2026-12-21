/* =========================================================================
   SAMPLE TOURS – Supabase Auth e-mails (sign-up confirmation, password reset)
   in all 14 site languages. The language is the one the customer used when
   signing up (user_metadata.lang); Supabase renders these Go templates.

   The button links back to the site with ?token_hash=…&type=…, which the
   site verifies itself – so the link works even when it is opened in a
   different browser or mail app than the one used to sign up.
   Applied by scripts/supabase-setup.mjs.
   ========================================================================= */
const T = {
  en: { c: ['Confirm your email – Sample Tours', 'Confirm your email address', 'Thanks for signing up with Sample Tours. Tap the button below to confirm your email address – after that you can log in and book.', 'Confirm email address', 'If you did not create an account, you can safely ignore this email.'],
        r: ['Reset your Sample Tours password', 'Reset your password', 'Tap the button below to choose a new password. For your security the link works once and expires in 1 hour.', 'Choose a new password', 'If you did not ask for this, ignore this email – your password stays the same.'] },
  ko: { c: ['이메일 인증 – 샘플 투어', '이메일 주소를 인증해 주세요', '샘플 투어에 가입해 주셔서 감사합니다. 아래 버튼을 눌러 이메일 인증을 완료하시면 바로 로그인하고 예약하실 수 있습니다.', '이메일 인증하기', '계정을 만들지 않으셨다면 이 이메일은 무시하셔도 됩니다.'],
        r: ['샘플 투어 비밀번호 재설정', '비밀번호 재설정', '아래 버튼을 눌러 새 비밀번호를 설정하세요. 보안을 위해 링크는 한 번만 사용할 수 있으며 1시간 후 만료됩니다.', '새 비밀번호 설정하기', '요청하지 않으셨다면 이 이메일을 무시하세요. 비밀번호는 변경되지 않습니다.'] },
  vi: { c: ['Xác nhận email – Sample Tours', 'Xác nhận địa chỉ email', 'Cảm ơn bạn đã đăng ký Sample Tours. Nhấn nút bên dưới để xác nhận email – sau đó bạn có thể đăng nhập và đặt chỗ.', 'Xác nhận email', 'Nếu bạn không tạo tài khoản, hãy bỏ qua email này.'],
        r: ['Đặt lại mật khẩu Sample Tours', 'Đặt lại mật khẩu', 'Nhấn nút bên dưới để chọn mật khẩu mới. Vì lý do bảo mật, liên kết chỉ dùng được một lần và hết hạn sau 1 giờ.', 'Chọn mật khẩu mới', 'Nếu bạn không yêu cầu, hãy bỏ qua email này – mật khẩu của bạn vẫn giữ nguyên.'] },
  ja: { c: ['メールアドレスの確認 – Sample Tours', 'メールアドレスを確認してください', 'Sample Toursにご登録いただきありがとうございます。下のボタンを押してメールアドレスを確認すると、ログインして予約できるようになります。', 'メールアドレスを確認する', 'お心当たりのない場合は、このメールを破棄してください。'],
        r: ['Sample Tours パスワードの再設定', 'パスワードの再設定', '下のボタンから新しいパスワードを設定してください。安全のため、リンクは1回のみ有効で、1時間で期限切れになります。', '新しいパスワードを設定する', 'お心当たりのない場合は、このメールを破棄してください。パスワードは変更されません。'] },
  zh: { c: ['确认您的邮箱 – Sample Tours', '请确认您的邮箱地址', '感谢您注册 Sample Tours。点击下方按钮确认邮箱后，即可登录并预订。', '确认邮箱', '如果您没有注册账户，请忽略此邮件。'],
        r: ['重置您的 Sample Tours 密码', '重置密码', '点击下方按钮设置新密码。为保障安全，链接仅可使用一次，1小时后失效。', '设置新密码', '如果不是您本人操作，请忽略此邮件，您的密码不会改变。'] },
  yue: { c: ['確認你嘅電郵 – Sample Tours', '請確認你嘅電郵地址', '多謝你註冊 Sample Tours。撳下面個掣確認電郵之後，就可以登入同預訂。', '確認電郵', '如果你冇註冊帳戶，可以唔理呢封電郵。'],
         r: ['重設你嘅 Sample Tours 密碼', '重設密碼', '撳下面個掣設定新密碼。為咗安全，連結只可以用一次，1個鐘後失效。', '設定新密碼', '如果唔係你本人要求，唔使理會呢封電郵，你嘅密碼唔會改變。'] },
  th: { c: ['ยืนยันอีเมลของคุณ – Sample Tours', 'กรุณายืนยันที่อยู่อีเมล', 'ขอบคุณที่สมัครกับ Sample Tours แตะปุ่มด้านล่างเพื่อยืนยันอีเมล จากนั้นคุณจะเข้าสู่ระบบและจองได้ทันที', 'ยืนยันอีเมล', 'หากคุณไม่ได้สร้างบัญชี สามารถเพิกเฉยต่ออีเมลนี้ได้'],
        r: ['รีเซ็ตรหัสผ่าน Sample Tours', 'รีเซ็ตรหัสผ่าน', 'แตะปุ่มด้านล่างเพื่อตั้งรหัสผ่านใหม่ เพื่อความปลอดภัย ลิงก์ใช้ได้ครั้งเดียวและหมดอายุใน 1 ชั่วโมง', 'ตั้งรหัสผ่านใหม่', 'หากคุณไม่ได้ร้องขอ โปรดเพิกเฉยต่ออีเมลนี้ รหัสผ่านของคุณจะไม่เปลี่ยนแปลง'] },
  id: { c: ['Konfirmasi email Anda – Sample Tours', 'Konfirmasi alamat email Anda', 'Terima kasih telah mendaftar di Sample Tours. Ketuk tombol di bawah untuk mengonfirmasi email – setelah itu Anda bisa masuk dan memesan.', 'Konfirmasi email', 'Jika Anda tidak membuat akun, abaikan email ini.'],
        r: ['Atur ulang kata sandi Sample Tours', 'Atur ulang kata sandi', 'Ketuk tombol di bawah untuk membuat kata sandi baru. Demi keamanan, tautan hanya berlaku sekali dan kedaluwarsa dalam 1 jam.', 'Buat kata sandi baru', 'Jika Anda tidak memintanya, abaikan email ini – kata sandi Anda tidak berubah.'] },
  ms: { c: ['Sahkan e-mel anda – Sample Tours', 'Sahkan alamat e-mel anda', 'Terima kasih kerana mendaftar dengan Sample Tours. Ketik butang di bawah untuk mengesahkan e-mel – selepas itu anda boleh log masuk dan menempah.', 'Sahkan e-mel', 'Jika anda tidak mencipta akaun, abaikan e-mel ini.'],
        r: ['Tetapkan semula kata laluan Sample Tours', 'Tetapkan semula kata laluan', 'Ketik butang di bawah untuk memilih kata laluan baharu. Demi keselamatan, pautan hanya boleh digunakan sekali dan tamat tempoh dalam 1 jam.', 'Pilih kata laluan baharu', 'Jika anda tidak memintanya, abaikan e-mel ini – kata laluan anda kekal sama.'] },
  pt: { c: ['Confirme seu e-mail – Sample Tours', 'Confirme seu endereço de e-mail', 'Obrigado por se cadastrar na Sample Tours. Toque no botão abaixo para confirmar seu e-mail – depois disso você já pode entrar e reservar.', 'Confirmar e-mail', 'Se você não criou uma conta, ignore este e-mail.'],
        r: ['Redefina sua senha da Sample Tours', 'Redefinir senha', 'Toque no botão abaixo para escolher uma nova senha. Por segurança, o link funciona uma vez e expira em 1 hora.', 'Escolher nova senha', 'Se você não pediu isso, ignore este e-mail – sua senha continua a mesma.'] },
  es: { c: ['Confirma tu correo – Sample Tours', 'Confirma tu dirección de correo', 'Gracias por registrarte en Sample Tours. Pulsa el botón de abajo para confirmar tu correo; después podrás iniciar sesión y reservar.', 'Confirmar correo', 'Si no creaste una cuenta, puedes ignorar este correo.'],
        r: ['Restablece tu contraseña de Sample Tours', 'Restablecer contraseña', 'Pulsa el botón de abajo para elegir una nueva contraseña. Por seguridad, el enlace funciona una sola vez y caduca en 1 hora.', 'Elegir nueva contraseña', 'Si no lo solicitaste, ignora este correo: tu contraseña no cambiará.'] },
  fr: { c: ['Confirmez votre e-mail – Sample Tours', 'Confirmez votre adresse e-mail', 'Merci de votre inscription sur Sample Tours. Touchez le bouton ci-dessous pour confirmer votre e-mail – vous pourrez ensuite vous connecter et réserver.', 'Confirmer l’e-mail', 'Si vous n’avez pas créé de compte, ignorez cet e-mail.'],
        r: ['Réinitialisez votre mot de passe Sample Tours', 'Réinitialiser le mot de passe', 'Touchez le bouton ci-dessous pour choisir un nouveau mot de passe. Par sécurité, le lien ne fonctionne qu’une fois et expire dans 1 heure.', 'Choisir un nouveau mot de passe', 'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail – votre mot de passe reste inchangé.'] },
  de: { c: ['Bestätigen Sie Ihre E-Mail – Sample Tours', 'Bitte bestätigen Sie Ihre E-Mail-Adresse', 'Danke für Ihre Registrierung bei Sample Tours. Tippen Sie auf die Schaltfläche unten, um Ihre E-Mail zu bestätigen – danach können Sie sich anmelden und buchen.', 'E-Mail bestätigen', 'Wenn Sie kein Konto erstellt haben, ignorieren Sie diese E-Mail.'],
        r: ['Sample Tours Passwort zurücksetzen', 'Passwort zurücksetzen', 'Tippen Sie auf die Schaltfläche unten, um ein neues Passwort festzulegen. Aus Sicherheitsgründen funktioniert der Link nur einmal und läuft nach 1 Stunde ab.', 'Neues Passwort festlegen', 'Wenn Sie das nicht angefordert haben, ignorieren Sie diese E-Mail – Ihr Passwort bleibt unverändert.'] },
  ar: { c: ['تأكيد بريدك الإلكتروني – Sample Tours', 'يرجى تأكيد بريدك الإلكتروني', 'شكرًا لتسجيلك في Sample Tours. اضغط الزر أدناه لتأكيد بريدك الإلكتروني، وبعدها يمكنك تسجيل الدخول والحجز.', 'تأكيد البريد الإلكتروني', 'إذا لم تقم بإنشاء حساب، يمكنك تجاهل هذه الرسالة.'],
        r: ['إعادة تعيين كلمة مرور Sample Tours', 'إعادة تعيين كلمة المرور', 'اضغط الزر أدناه لاختيار كلمة مرور جديدة. لأمانك، يعمل الرابط مرة واحدة وتنتهي صلاحيته خلال ساعة.', 'اختيار كلمة مرور جديدة', 'إذا لم تطلب ذلك، تجاهل هذه الرسالة – ستبقى كلمة مرورك كما هي.'] },
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Go template: pick by the sign-up language, English when unknown/missing
const byLang = (pick) => {
  const langs = Object.keys(T).filter((l) => l !== 'en');
  return '{{ $l := or .Data.lang "en" }}' + langs.map((l, i) => `{{ ${i ? 'else if' : 'if'} eq $l "${l}" }}${pick(l)}`).join('') + `{{ else }}${pick('en')}{{ end }}`;
};

function layout(kind, link) {
  const block = (l) => {
    const [, h, p, btn, note] = T[l][kind];
    const dir = l === 'ar' ? 'rtl' : 'ltr';
    return `<div dir="${dir}" style="text-align:${dir === 'rtl' ? 'right' : 'left'}">
<h1 style="font-size:20px;margin:0 0 12px;color:#14254d">${esc(h)}</h1>
<p style="font-size:15px;line-height:1.6;margin:0 0 22px">${esc(p)}</p>
<p style="margin:0 0 22px;text-align:center"><a href="${link}" style="display:inline-block;background:#237a52;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 26px;border-radius:999px;font-size:15px">${esc(btn)}</a></p>
<p style="font-size:12px;color:#5a6170;margin:0">${esc(note)}</p></div>`;
  };
  return `<!doctype html><html><body style="margin:0;background:#f6f2ea;font-family:Arial,Helvetica,sans-serif;color:#1a1d26">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f2ea;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#14254d;padding:18px;text-align:center"><img src="{{ .SiteURL }}/assets/img/logo.png" width="64" height="64" alt="Sample Tours" style="border-radius:50%"></td></tr>
<tr><td style="padding:26px 24px">${byLang(block)}</td></tr>
<tr><td style="padding:14px 24px;background:#f6f2ea;font-size:12px;color:#5a6170;text-align:center">Sample Tours · LUV the Way You Travel</td></tr>
</table></td></tr></table></body></html>`;
}

export function authEmailConfig() {
  const confirmLink = '{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email';
  const resetLink = '{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery';
  return {
    mailer_subjects_confirmation: byLang((l) => T[l].c[0]),
    mailer_templates_confirmation_content: layout('c', confirmLink),
    mailer_subjects_recovery: byLang((l) => T[l].r[0]),
    mailer_templates_recovery_content: layout('r', resetLink),
  };
}
