/**
 * "Forgot password": the words, the rules for a new password and what the answers of the login service mean.
 * Self-contained: other Galmee apps copy src/lib/galmee unchanged.
 */

export const MIN_PASSWORD = 10;
/** Set by /auth/reset for the person whose link was opened; without it nobody changes a password on a phone left open. */
export const RESET_COOKIE = "galmee_reset";
export const RESET_MINUTES = 30;

export type PasswordProblem = "short" | "long" | "differ";
/** What is wrong with a new password, or null. 72 bytes is the most the login service reads (an Amharic letter takes three). */
export function passwordProblem(password: unknown, again: unknown): PasswordProblem | null {
  if (typeof password !== "string" || password.length < MIN_PASSWORD) return "short";
  if (new TextEncoder().encode(password).length > 72) return "long";
  return password === again ? null : "differ";
}

type ServiceError = { status?: number; code?: string } | null;

/**
 * What a request for a link came to, as far as the person may know. "No more emails this hour" and "the email could not be
 * sent" are only ever answered for an address that has an account, so both read like "sent": the text says what to do when
 * nothing arrives. "busy" (too many tries from one connection) and "failed" (no answer) come for every address.
 */
export type ResetAnswer = "sent" | "busy" | "failed" | "email";
export function resetAnswer(error: ServiceError): ResetAnswer {
  if (!error) return "sent";
  if (error.code === "over_request_rate_limit") return "busy";
  if (error.code === "email_address_invalid" || error.code === "validation_failed") return "email";
  const status = error.status ?? 0;
  return status < 400 || status === 502 || status === 503 || status === 504 ? "failed" : "sent";
}

/** Why a new password was not saved. */
export type SaveProblem = PasswordProblem | "same" | "weak" | "link" | "later";
export function saveProblem(error: ServiceError): SaveProblem | null {
  if (!error) return null;
  if (error.code === "same_password") return "same";
  if (error.code === "weak_password") return "weak";
  const status = error.status ?? 0;
  return status === 429 || status < 400 || status >= 500 ? "later" : "link";
}

export type PasswordState = { error?: Exclude<ResetAnswer, "sent"> | SaveProblem; done?: boolean } | undefined;

type Words = Record<
  "forgot" | "intro" | "oldLink" | "email" | "send" | "sent" | "noMail" | "back" | "choose" | "password" | "again" | "save" | "others" | NonNullable<NonNullable<PasswordState>["error"]>,
  string
>;

const WORDS: Record<"am" | "om" | "en", Words> = {
  en: {
    forgot: "Forgot password?",
    intro: "You get an email with a link. With it you choose a new password.",
    oldLink: "This link does not work any more, or it was opened in another browser. Ask for a new one here and open it in this same browser.",
    email: "Enter a valid email address.",
    send: "Send me a link",
    sent: "If this email has an account, a link is on its way. Open it on this phone or computer, in this same browser. Look in Spam too.",
    noMail: "No email after 10 minutes? Only a few emails can go out each hour. Try again in an hour, or ask for help: staff ask the owner, the owner asks the person who set up Galmee.",
    back: "Back to log in",
    choose: "Choose a new password",
    password: "New password",
    again: "The same password again",
    save: "Save and log in",
    others: "Every other phone or computer that is logged in with this account is logged out.",
    short: `Password must be at least ${MIN_PASSWORD} characters.`,
    long: "This password is too long. Choose a shorter one.",
    differ: "The two passwords are not the same.",
    same: "This is the password you have now. Choose another one.",
    weak: "This password is too easy to guess. Choose another one.",
    link: "This link has run out. Ask for a new one.",
    later: "The password could not be saved right now. Wait a few minutes and try again.",
    busy: "Too many tries. Wait a few minutes and try again.",
    failed: "The email could not be sent right now. Wait a few minutes and try again.",
  },
  am: {
    forgot: "የይለፍ ቃል ረስተዋል?",
    intro: "ሊንክ ያለው ኢሜይል ይደርስዎታል። በእሱ አዲስ የይለፍ ቃል ይመርጣሉ።",
    oldLink: "ይህ ሊንክ ከአሁን በኋላ አይሠራም፣ ወይም በሌላ ብሮውዘር ተከፍቷል። እዚህ አዲስ ይጠይቁና በዚሁ ብሮውዘር ይክፈቱት።",
    email: "ትክክለኛ ኢሜይል ያስገቡ።",
    send: "ሊንክ ላክልኝ",
    sent: "ይህ ኢሜይል መለያ ካለው ሊንኩ እየተላከ ነው። በዚሁ ስልክ ወይም ኮምፒውተር፣ በዚሁ ብሮውዘር ይክፈቱት። Spam ውስጥም ይመልከቱ።",
    noMail: "ከ10 ደቂቃ በኋላ ኢሜይል ካልደረሰ፦ በሰዓት ጥቂት ኢሜይሎች ብቻ ይላካሉ። ከአንድ ሰዓት በኋላ እንደገና ይሞክሩ ወይም እርዳታ ይጠይቁ፦ ሠራተኛ ባለቤቱን፣ ባለቤት ደግሞ ገልሜን ያዘጋጀላቸውን ሰው ይጠይቁ።",
    back: "ወደ መግቢያ ተመለስ",
    choose: "አዲስ የይለፍ ቃል ይምረጡ",
    password: "አዲስ የይለፍ ቃል",
    again: "ያንኑ የይለፍ ቃል እንደገና",
    save: "አስቀምጥና ግባ",
    others: "በዚህ መለያ የገቡ ሌሎች ስልኮችና ኮምፒውተሮች ሁሉ ይወጣሉ።",
    short: `የይለፍ ቃል ቢያንስ ${MIN_PASSWORD} ፊደላት መሆን አለበት።`,
    long: "ይህ የይለፍ ቃል በጣም ረጅም ነው። አጠር ያለ ይምረጡ።",
    differ: "ሁለቱ የይለፍ ቃላት አንድ አይደሉም።",
    same: "ይህ አሁን ያለዎት የይለፍ ቃል ነው። ሌላ ይምረጡ።",
    weak: "ይህ የይለፍ ቃል በቀላሉ ይገመታል። ሌላ ይምረጡ።",
    link: "የዚህ ሊንክ ጊዜ አልፏል። አዲስ ይጠይቁ።",
    later: "የይለፍ ቃሉን አሁን ማስቀመጥ አልተቻለም። ጥቂት ደቂቃዎች ጠብቀው እንደገና ይሞክሩ።",
    busy: "ብዙ ጊዜ ተሞክሯል። ጥቂት ደቂቃዎች ጠብቀው እንደገና ይሞክሩ።",
    failed: "ኢሜይሉን አሁን መላክ አልተቻለም። ጥቂት ደቂቃዎች ጠብቀው እንደገና ይሞክሩ።",
  },
  om: {
    forgot: "Jecha icciitii dagattanii?",
    intro: "Imeeliin liinkii qabu isin gaha. Isaan jecha icciitii haaraa filattu.",
    oldLink: "Liinkiin kun kana booda hin hojjetu, yookaan biraawzara biraatiin baname. Asitti haaraa gaafadhaatii biraawzaruma kanaan banaa.",
    email: "Imeelii sirrii galchaa.",
    send: "Liinkii naaf ergi",
    sent: "Imeeliin kun herrega yoo qabaate, liinkiin ergamaa jira. Bilbiluma yookaan kompiitaruma kana irratti, biraawzaruma kanaan banaa. Spam keessas ilaalaa.",
    noMail: "Daqiiqaa 10 booda imeeliin hin dhufnee? Sa'aatiitti imeelii muraasa qofatu ergama. Sa'aatii tokko booda irra deebi'aa yaalaa, yookaan gargaarsa gaafadhaa: hojjetaan abbaa qabeenyaa, abbaan qabeenyaa immoo nama Galmee isaaf qopheesse haa gaafatu.",
    back: "Gara seensaatti deebi'i",
    choose: "Jecha icciitii haaraa filadhaa",
    password: "Jecha icciitii haaraa",
    again: "Jechuma icciitii sana irra deebi'aa",
    save: "Olkaa'iitii seeni",
    others: "Bilbilli yookaan kompiitarri biraa herrega kanaan seene hundi ni ba'a.",
    short: `Jechi icciitii yoo xiqqaate qubee ${MIN_PASSWORD} ta'uu qaba.`,
    long: "Jechi icciitii kun baay'ee dheeraadha. Kan gabaabaa filadhaa.",
    differ: "Jechoonni icciitii lamaan wal hin fakkaatan.",
    same: "Kun jecha icciitii amma qabdanii dha. Kan biraa filadhaa.",
    weak: "Jechi icciitii kun salphaatti tilmaamama. Kan biraa filadhaa.",
    link: "Yeroon liinkii kanaa darbeera. Haaraa gaafadhaa.",
    later: "Jecha icciitii amma olkaa'uun hin danda'amne. Daqiiqaa muraasa eegaatii irra deebi'aa yaalaa.",
    busy: "Yeroo baay'ee yaalameera. Daqiiqaa muraasa eegaatii irra deebi'aa yaalaa.",
    failed: "Imeelii amma erguun hin danda'amne. Daqiiqaa muraasa eegaatii irra deebi'aa yaalaa.",
  },
};
export const passwordWords = (lang: string): Words => WORDS[lang as keyof typeof WORDS] ?? WORDS.en;
