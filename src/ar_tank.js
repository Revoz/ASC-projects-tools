/* Arabic of the texts added in v6 by one part of the tool. Exact texts in A, texts with numbers in R */
(function(){const A=APP.ar,R=APP.data.arRules,N={Shell:'الجدار',Bottom:'القاع',Roof:'السقف',shell:'الجدار',bottom:'القاع',roof:'السقف'},I=x=>'\u2066'+x+'\u2069';
const parts=s=>s.replace(/(Shell|Bottom|Roof) ([\d.]+) mm \(new tank: ([\d.]+) mm\)/g,(m,a,b,c)=>`${N[a]} ${I(b)} مم (في خزان جديد: ${I(c)} مم)`).replace(/, /g,'، ');
Object.assign(A,{
"Local bending of the shell at the legs is not checked by this tool: the maker must send this calculation (WRC 537 or FEA).":"هذه الأداة لا تفحص انحناء الجدار الموضعي عند الأرجل: يجب أن يرسل المصنّع هذا الحساب (WRC 537 أو FEA).",
"Local bending of the shell at the brackets is not checked by this tool: the maker must send this calculation (WRC 537 or FEA).":"هذه الأداة لا تفحص انحناء الجدار الموضعي عند الكوابيل: يجب أن يرسل المصنّع هذا الحساب (WRC 537 أو FEA).",
"Local bending of the shell at the legs":"انحناء الجدار الموضعي عند الأرجل",
"Local bending of the shell at the brackets":"انحناء الجدار الموضعي عند الكوابيل",
"not checked by this tool":"لا تفحصه هذه الأداة",
"Distance from the shell to the centre of the leg":"المسافة من الجدار إلى مركز الرجل",
"Moment of the leg load on the pad":"عزم حمل الرجل على لوح التقوية",
"Side push at the pad edge":"الدفع الجانبي عند حافة لوح التقوية",
"Loads on the pad of one leg":"الأحمال على لوح تقوية رجل واحدة",
"Loads on the pad of one bracket":"الأحمال على لوح تقوية كابولي واحد",
"Calculation that the maker must send":"حساب يجب أن يرسله المصنّع",
"Shell plate entered, against the smallest plate for a new tank":"سُمك الجدار المُدخل مقابل أصغر سُمك لخزان جديد",
"Bottom plate entered, against the smallest plate for a new tank":"سُمك القاع المُدخل مقابل أصغر سُمك لخزان جديد",
"Roof plate entered, against the smallest plate for a new tank":"سُمك السقف المُدخل مقابل أصغر سُمك لخزان جديد",
"This alone is not a fault. The checks for the measured plate decide: vacuum, cone joint, shell above the legs and the smallest wall. Do not copy this plate for a new tank.":"هذا وحده ليس عيباً. القرار لفحوصات السُمك المقاس: التفريغ، وصلة المخروط، الجدار فوق الأرجل، وأصغر سُمك للجدار. لا تنقل هذا السُمك إلى خزان جديد.",
"Good small tanks are often made this way. Write your own design basis in the order, or enter the thicker plate. Do not accept \"API 650\" on the nameplate.":"كثير من الخزانات الصغيرة الجيدة يُصنع هكذا. اكتب أساس التصميم في أمر الشراء، أو أدخل السُمك الأكبر. لا تقبل كتابة \"API 650\" على لوحة البيانات.",
"Do not accept a thinner plate only because the pressure calculation allows it.":"لا تقبل لوحاً أرق لمجرد أن حساب الضغط يسمح به."
});
const ld=(d,s,a,b)=>`${I(d)} كيلو نيوتن لأسفل، ${I(s)} كيلو نيوتن جانبياً، والدفع الجانبي ${b?`من ${I(a)} إلى ${I(b)}`:I(a)} كيلو نيوتن عند حافة لوح التقوية`;
R.unshift(
[/^Give the maker these loads for one (leg|bracket): (\S+) kN down, (\S+) kN sideways, side push (\S+?)(?: to (\S+))? kN at the pad edge\. .*$/,(m,k,d,s,a,b)=>`أعطِ المصنّع هذه الأحمال ${k==='leg'?'لرجل واحدة':'لكابولي واحد'}: ${ld(d,s,a,b)}. استخدم لوح تقوية مستدير الحواف، بسُمك الجدار على الأقل، ملحوماً من كل الجهات. هذه نقطة ضعف شائعة في هذه الخزانات.`],
[/^The maker must send this calculation \(WRC 537 or FEA\)\. Load on one (leg|bracket): (\S+) kN down, (\S+) kN sideways, side push (\S+?)(?: to (\S+))? kN at the pad edge\.$/,(m,k,d,s,a,b)=>`يجب أن يرسل المصنّع هذا الحساب (WRC 537 أو FEA). الحمل على ${k==='leg'?'رجل واحدة':'كابولي واحد'}: ${ld(d,s,a,b)}.`],
[/^The entered (shell|bottom|roof) plate of ([\d.]+) mm is too thin for a new tank of this size\. The smallest plate is ([\d.]+) mm\.$/,(m,a,b,c)=>`السُمك المُدخل (${N[a]}) ${I(b)} مم رقيق جداً لخزان جديد بهذا الحجم. أصغر سُمك هو ${I(c)} مم.`],
[/^Use ([\d.]+) mm or more, or clear the value and let the tool choose\. .*/,"استخدم $1 مم أو أكثر، أو امسح القيمة ودع الأداة تختار. السائل وحده قد يحتاج أقل، لكن اللوح الرقيق يتلف بسهولة من اللحام والرفع والتفريغ."],
[/^((?:Shell|Bottom|Roof) [\d.]+ mm \(new tank: .*)\. This tank has thinner plate than a new tank of this size would get\.$/,(m,a)=>`${parts(a)}. ألواح هذا الخزان أرق مما يأخذه خزان جديد بهذا الحجم.`],
[/^This is not an API 650 tank: (.*)\.$/,(m,l)=>`هذا ليس خزان API 650: ${l.replace(/the (shell|roof) is ([\d.]+) mm and API 650 asks for ([\d.]+) mm/g,(q,a,b,c)=>`${N[a]} ${I(b)} مم والمواصفة تطلب ${I(c)} مم`).replace(/, and /g,'، و')}.`],
[/^Strength needs only ([\d.]+) mm\. The ([\d.]+) mm plate is the value used here, not a result of this check\.$/,"المتانة تحتاج $1 مم فقط. السُمك $2 مم هو القيمة المستخدمة هنا، وليس نتيجة هذا الفحص."],
[/^Strength needs only ([\d.]+) mm\. The ([\d.]+) mm plate comes from the load above the legs\.$/,"المتانة تحتاج $1 مم فقط. السُمك $2 مم سببه الحمل فوق الأرجل."],
[/^Strength needs only ([\d.]+) mm\. The ([\d.]+) mm plate comes from welding, handling and dents\.$/,"المتانة تحتاج $1 مم فقط. السُمك $2 مم سببه اللحام والنقل والانبعاجات."]
);
})();
