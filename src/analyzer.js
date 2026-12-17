(function (root) {
  'use strict';

  var DEFAULT_STOPWORDS = [
    // English
    'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'while', 'as', 'at', 'by', 'for', 'from',
    'in', 'into', 'of', 'on', 'onto', 'to', 'up', 'with', 'about', 'after', 'before', 'between', 'under', 'over',
    'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'do', 'does', 'did', 'have', 'has', 'had', 'will',
    'would', 'could', 'should', 'can', 'may', 'might', 'must', 'shall', 'i', 'me', 'my', 'mine', 'we', 'us', 'our',
    'you', 'your', 'yours', 'he', 'him', 'his', 'she', 'her', 'hers', 'it', 'its', 'they', 'them', 'their',
    'this', 'that', 'these', 'those', 'there', 'here', 'where', 'what', 'which', 'who', 'whom', 'why', 'how',
    'not', 'no', 'yes', 'so', 'too', 'very', 'just', 'only', 'also', 'than', 'all', 'any', 'some', 'such', 'own',
    'same', 'other', 'more', 'most', 'out', 'off', 'now', 'get', 'got', 'one', 'two', 'like', 'know', 'said',
    'dear', 'customer', 'thankyou', 'thanks', 'team', 'www', 'com', 'http', 'https', 'org', 'net',
    // Common Hinglish / Romanized Hindi
    'hai', 'hain', 'hun', 'hu', 'tha', 'thi', 'the', 'ho', 'hota', 'hoti', 'hote', 'hona', 'hogi', 'hoga', 'honge',
    'huye', 'hui', 'hua', 'ka', 'ki', 'ke', 'ko', 'se', 'me', 'mein', 'per', 'par', 'pe', 'bhi', 'to', 'toh', 'hi',
    'na', 'nahi', 'nhi', 'nshi', 'ni', 'ne', 'ye', 'yeh', 'wo', 'woh', 'yh', 'kya', 'kyu', 'kyo', 'kyon', 'kyoki',
    'kyunki', 'kar', 'karo', 'kare', 'karta', 'karti', 'karte', 'karna', 'karni', 'karne', 'kiya', 'kiye', 'kra',
    'rha', 'rhi', 'rhe', 'raha', 'rahi', 'rahe', 'gya', 'gyi', 'gye', 'gaya', 'gayi', 'gaye', 'aur', 'ya', 'ab',
    'jab', 'tab', 'kab', 'ek', 'sab', 'koi', 'kuch', 'kuchh', 'jo', 'jisse', 'jis', 'jiski', 'jiske', 'jinka',
    'jisko', 'apna', 'apni', 'apne', 'tum', 'tu', 'tujhe', 'tujh', 'tera', 'teri', 'tere', 'tumhare', 'tumhari',
    'tumhara', 'tumhe', 'tumse', 'mera', 'meri', 'mere', 'mujhe', 'mujhse', 'hum', 'hmare', 'hmari', 'ham', 'us',
    'use', 'uski', 'uska', 'uske', 'usse', 'unhe', 'unka', 'unki', 'unke', 'unhone', 'iski', 'iske', 'iska', 'isse',
    'inhe', 'inka', 'tak', 'li', 'liye', 'liye', 'dya', 'diya', 'di', 'de', 'do', 'lo', 'le', 'ja', 'jaye', 'jata',
    'jati', 'jate', 'aa', 'aya', 'ayi', 'aye', 'ata', 'ati', 'ate', 'aaj', 'kal', 'abhi', 'phir', 'fir', 'bas',
    'khair', 'sirf', 'bina', 'saath', 'sath', 'wala', 'wali', 'wale', 'baat', 'bat', 'baten', 'baatein', 'bol',
    'bola', 'boli', 'bole', 'bolna', 'bolne', 'kaha', 'kha', 'kah', 'rahega', 'rahegi', 'sakto', 'sakta', 'sakti',
    'sakte', 'sake', 'pata', 'pta', 'lag', 'lga', 'lagi', 'lage', 'lagta', 'lagti', 'lagte', 'yha', 'wha', 'yaha',
    'waha', 'kaha', 'kahi', 'kon', 'kaun', 'aisa', 'aisi', 'aise', 'waisa', 'vaisa', 'vaisi', 'vaise', 'itna',
    'itni', 'itne', 'utna', 'bahut', 'bhut', 'jyada', 'jada', 'kam', 'thoda', 'kisi', 'inko', 'isko', 'usko', 'mujhe',
    'chalo', 'chal', 'mat', 'to', 'so', 're', 'ok', 'ji', 'yaar', 'arre', 'are', 'bna', 'ban', 'bni', 'bante',
    'mile', 'mila', 'mili', 'mil', 'pad', 'padi', 'pade', 'padta', 'padegi', 'padega', 'deti', 'deta', 'dete', 'dene',
    'leta', 'leti', 'lete', 'lene', 'dekho', 'dekh', 'dekha', 'dekhi', 'dekhne', 'karti', 'nikla', 'nikle', 'pahle',
    'pehle', 'baad', 'uper', 'upar', 'niche', 'pass', 'paas', 'door', 'dur', 'andar', 'bahar', 'idhar', 'udhar',
    'sara', 'sari', 'sare', 'har', 'her', 'pura', 'puri', 'pure', 'apne', 'wala', 'wale', 'wali', 'ab', 'jabki',
    'h', 'k', 'n', 'm', 's', 't', 'd', 'r', 'u', 'v', 'x', 'y', 'z',
    // Common Devanagari / Hindi stopwords
    'है', 'हैं', 'का', 'की', 'के', 'को', 'में', 'से', 'पर', 'और', 'नहीं', 'भी', 'तो', 'ही',
    'यह', 'वह', 'जो', 'कि', 'ने', 'थे', 'था', 'थी', 'हो', 'एक', 'कर', 'करने', 'किया', 'लिए',
    'इस', 'उस', 'हम', 'तुम', 'आप', 'मैं', 'ये', 'वो', 'जब', 'तब', 'क्यों', 'क्या', 'कोई', 'कुछ'
  ];

  var DEFAULT_CATEGORIES = [
    {
      id: 'profanity',
      label: 'Profanity / Explicit',
      color: 'red',
      description: 'Explicit sexual profanity, vulgar abuses, prostitution/pimp/bastard terms, and spelling variants (maskable in Privacy Mode).',
      maskable: true,
      keywords: [
        'rand', 'randi*', 'randdi*', 'raand*', 'randio*', 'randdio*', 'randdilo*',
        'chutiy*', 'chud', 'chuda', 'chudai', 'chudao', 'chudwao', 'chudwa*', 'chudta', 'chudti', 'chudte', 'chudne', 'chudv*',
        'madarchod*', 'behenchod*', 'bhenchod*', 'bhosd*', 'bsdk', 'bkl', 'mc', 'bc',
        'laud*', 'loda*', 'lund*', 'land pakad',
        'rakhail*', 'rakhil*', 'vrakhail*',
        'raddi*', 'raddio*', 'raddiyo*', 'raddipan*', 'raddiya*',
        'vaishya*', 'veshya*', 'bhadu', 'bhadua', 'bhadue', 'bhadubo', 'bhaduy*', 'bhadw*', 'bhadve*',
        'dalal*', 'dlal*', 'dallo*', 'kotha', 'kothe', 'kote pe', 'mujra',
        'haram*', 'hram*', 'hag diya', 'bhad me', 'bhaad me',
        'bullshit', 'bulshit', 'fuck*', 'shit', 'bastard', 'bitch', 'asshole'
      ]
    },
    {
      id: 'slurs',
      label: 'Slurs & Dehumanizing',
      color: 'purple',
      description: 'Casteist, gendered/transphobic, character-assassination, animal, demonizing, and ableist slurs (maskable in Privacy Mode).',
      maskable: true,
      keywords: [
        // Casteist slurs
        'chamar*', 'achhut*', 'achhoot*', 'bhangi*', 'chuhra*', 'chuhda*',
        'kujaat*', 'kujat*', 'gair jaat', 'neechi jaat', 'neechi jast',
        'nichle tapke', 'neeche tapke', 'nichle star',
        // Gendered / transphobic / masculinity slurs
        'hijda*', 'hizda*', 'chhakka*', 'chakka', 'chakke', 'chakko', 'napunsak*', 'napushak*',
        'namard*', 'namar', 'namardo', 'nanardangi', 'chudi pahan*', 'chudi gift',
        'tali baj*', 'tali bja*',
        // Character assassination / sexualized slurs
        'badchal*', 'badchan*', 'bhadchal*', 'charitraheen*', 'charitrahin*', 'charitra hin',
        'charitrahinta', 'kulta*', 'bhagelu*', 'bagelu*', 'bhagela',
        'muh maar*', 'muh mar*', 'muh kala', 'nain matka', 'nainmatka',
        'nanga naach', 'nanga admi', 'nangpan', 'nagga',
        'ayyasi*', 'ayasi*', 'aiyyasi*', 'ayyas', 'ayasin',
        'loose character', 'vyabhichar*', 'rangreli*', 'rang reliya', 'tharak',
        // Animal / insect dehumanization
        'kutta*', 'kutte*', 'kutiya*', 'kutio*', 'kutiiyo*', 'kuttapan*',
        'suar*', 'gadha*', 'gdhe', 'janwar*', 'jaanwar*', 'janvar*', 'janbar*',
        'jangli*', 'janli', 'nali ka kida', 'nali ke kide', 'kide pad*',
        'deemak', 'dimak', 'saap', 'naag', 'nagin', 'chamgadar*', 'chamgadan*',
        'lomadi*', 'lomdi*', 'ullu', 'bhediye', 'chuha', 'chuhe', 'adhimanav',
        // Demonizing / witchcraft / extremist labels
        'dayan*', 'dayn', 'daysn', 'chudail*', 'rakshas*', 'raksho*',
        'shaitan*', 'shaitaniyat', 'pishach*', 'pisach*', 'asur',
        'darinda*', 'darindgi', 'daridagi', 'haiwan*', 'haivaniyat*',
        'dusta', 'dusht*', 'bhakshak*', 'shurpnakha*', 'surpnakha*', 'shuprdnakha*',
        'tadka', 'kumbhakaran*', 'kumbhkaran*', 'kabandh', 'kalankit', 'kalyug*',
        'aatankwadi*', 'talibani', 'al kaida',
        // Ableist / mental-health stigma
        'pagal*', 'paglo*', 'pagalpan*', 'adh paglu', 'adha pagal', 'adhar pagal',
        'mental', 'mentally', 'psycho*', 'pchyo', 'sirri', 'jhakki', 'sanki',
        'mand buddhi', 'half mind', 'dimag dead', 'dimag khali', 'dimag kharab',
        'dimagi problem', 'dimagi dikkat', 'dimag se bimar', 'mansik rogi', 'nansik rogi',
        'apahis', 'baisakhi', 'kath ke ullu', 'buddhi hin', 'buddhi band', 'buddhi kund',
        'beakal', 'bedimag'
      ]
    },
    {
      id: 'abuse',
      label: 'Personal Abuse / Insults',
      color: 'fuchsia',
      description: 'Personal insults, class/status humiliation, shaming, and hostile name-calling (maskable in Privacy Mode).',
      maskable: true,
      keywords: [
        'neech*', 'nichta*', 'nichli', 'neeche darze', 'neeche level',
        'kamin*', 'kameen*', 'kaneen',
        'ghatiya*', 'gatiya', 'ghantiya', 'ghtiya', 'ghinaun*', 'ghinoun*', 'ghinin*', 'ghin',
        'ochh*', 'ocche', 'uchhak*', 'uchhachh*', 'uchchku',
        'chibla*', 'chiblu*', 'chibadpan', 'cheelar', 'chhapri*', 'chapri*',
        'jahil*', 'gawar*', 'gwar*', 'gawaro*', 'anpad*', 'anpadh*',
        'dakkan*', 'ghanchakkar', 'chhichha ledar', 'uthai gira', 'malichhin',
        'nirlajj*', 'besharm*', 'besharam*', 'besham', 'sharam', 'behay*', 'behaiy*',
        'begairat*', 'vaigairat*', 'behood*', 'behud*',
        'bhikhar*', 'bhikar*', 'bhikaran*', 'bhikh', 'bheekh', 'kangal*',
        'nikkam*', 'nikkm*', 'nakar*', 'nalayak*', 'nakabil*', 'nakta',
        'kayar*', 'kayr*', 'darpok', 'dogla*', 'doglapan', 'gaddar*',
        'makkar*', 'maakar', 'dhurt*', 'dhurta*', 'durt', 'kutil*', 'kapti', 'kapat',
        'chhal', 'chalbaaz*', 'chalbazi', 'dagi', 'daagdar',
        'murakh*', 'murak*', 'moorkh*', 'bewakoof*', 'bewakuf*',
        'stupid', 'dumb*', 'dumbo', 'pathetic', 'disgusting', 'shameless',
        'shame on you', 'same on you', 'lanat*', 'dhikkar*', 'thuk*', 'thu thu',
        'chhee', 'chhi', 'fissadi', 'schoolchi', 'gunda*', 'gundo', 'luchh*', 'lafang*',
        'sharabi*', 'sharaabi*', 'shrab*', 'awara*', 'tuksh*', 'jokar',
        'kida', 'kachra', 'kichad', 'keechad', 'ganda', 'gandi', 'gandgi', 'badbudar',
        'kalesh*', 'jhagdalu*', 'jhagdadu', 'narcissist', 'toxic', 'evil', 'villain',
        'loser', 'idiot', 'trash', 'damn', 'creep*', 'nonsense',
        '3rd class', '3 class', '3class', '2kodi*', '2 kodi*', '2 kaudi*', 'low level',
        'gali', 'galauz', 'gali galauj', 'gali galause', 'kupatra',
        'badtameez*', 'badtamiz*', 'abhadra*', 'abharta*', 'asabhya*', 'ashabhy*',
        'ashamajik', 'asamajik', 'nikrit', 'nimn koti', 'nimn star',
        'adham', 'niradham', 'adharmi*', 'adharmin', 'papi*', 'paapi*', 'papin',
        'kukarm*', 'lichchad', 'grhana', 'grana', 'chhoti soch'
      ]
    },
    {
      id: 'threat',
      label: 'Threat / Harm / Curses',
      color: 'rose',
      description: 'Warnings, curses, death wishes, physical violence, self-harm mentions, or intimidation phrasing.',
      keywords: [
        'marungi', 'marunga', 'maarenge', 'mar ja*', 'marega', 'maregi', 'mar jay*', 'maut',
        'marna', 'maro', 'dub maro', 'kutto ki maut', 'kutto se battar', 'kutte se battar',
        'ghisat ghisat', 'til til', 'lakwa', 'jinda lash', 'bheekh mange*', 'nali ka pani',
        'durgati', 'kugat', 'baddua*', 'sharap*', 'shrap*', 'satyanash*', 'sarv naas',
        'sarvnash', 'vansh nash', 'naash', 'vidhwa', 'kafan', 'sad sad', 'sad ke',
        'sadega', 'sadegi', 'sadoge', 'sad jay*', 'battar', 'narak', 'bish', 'vish',
        'zahar', 'zeher', 'tadap*', 'khoon ke ansoo', 'sar pe be bhav', 'bebhav',
        'chappal*', 'chappl*', 'jute*', 'dande se', 'lohe ki rod', 'hathauda',
        'gala d*', 'gla d*', 'murder*', 'katl', 'jinda jla*', 'acid', 'bhasm',
        'khal khich', 'chourahe per', 'chaurahe per', 'photo jla*', 'beghar', 'dhakke mar',
        'maarpit', 'marpit', 'maar pit', 'dhamki*', 'dhamkaye*',
        'intezar', 'intezaar', 'bhugt*', 'bachane', 'dekh lungi', 'dekh lunga',
        'threat', 'kill', 'die', 'harm', 'destroy', 'tabah', 'barbad*', 'barbaad*',
        'khatam kar*', 'suicide', 'khud mar', 'marne ki', 'marne ke alawa', 'mar jau*',
        'jaise rakkha', 'police ko bhej*'
      ]
    },
    {
      id: 'legal',
      label: 'Legal / Police',
      color: 'amber',
      description: 'Court, police, legal sections, case filings, proof, harassment, or divorce references.',
      keywords: [
        'court', 'kachheri', 'kacheri', 'police', 'case', '420', '498a', '313', 'section 9',
        'dv', 'dv case', 'domestic violence', 'cruelty', 'mental cruelty', 'torture', 'tourcher',
        'harass*', 'harras*', 'hrass*', 'pratadna', 'pratadit', 'yatna', 'man hani', 'defam*',
        'fir', 'adultery', 'divorce', 'devorce', 'talak', 'alimony', 'lawyer', 'advocate', 'vakil',
        'judge', 'mediation', 'high court', 'supreme court', 'notice', 'legal', 'proof', 'evidence',
        'suboot', 'saboot', 'sabut', 'screenshot', 'recording', 'chatting', 'gwah', 'witness',
        'file', 'karwagi', 'karwaungi', 'thana', 'complaint', 'complain', 'online complain',
        'courtroom', 'maintenance', 'summon*', 'warrant', 'jail', 'ipc', 'bns', 'section',
        'criminal', 'apradhi', 'gunehgar', 'blackmail*', '112', 'sakhi kendra', 'panchayat',
        'tamasha', 'beech chaurahe'
      ]
    },
    {
      id: 'financial',
      label: 'Money / Assets',
      color: 'emerald',
      description: 'Financial, dowry/gifts, salary, property, jewellery, theft, or status remarks.',
      keywords: [
        'paisa', 'paise', 'money', 'kharcha', 'kharch', 'salary', 'salari', 'income',
        'lakh', 'crore', 'hazar', 'hzar', 'rupee*', 'rs', 'plot', 'flat', 'zameen', 'jaydad',
        'property', 'car', 'jewellery', 'jewelry', 'jewer', 'gahne', 'gold', 'sone', 'sona',
        'haar', 'chandi', 'mangalsutra', 'payal', 'kamar band', 'chadawa', 'chadhawa',
        'dahej', 'dhej', 'dhrj', 'dowry', 'shadi', 'shaadi', 'wedding', 'lutne', 'batorna',
        'chori', 'chor', 'lutera', 'lutero', 'luteri', 'saman',
        'aukat', 'aukaat', 'haisiyat', 'haiyat', 'bhikhari', 'bhikari', 'bhikhariyo', 'kamane',
        'sasta', 'saste', 'kimat', 'keemat', 'value', 'status', 'garib', 'gareeb', 'ameer',
        'bill', 'bank', 'bank account', 'account', 'nominee', 'fd', 'ppf', 'loan', 'debt',
        'payment', 'paid', 'pay', 'cost', 'budget', 'rent', 'kiraya', 'room rent'
      ]
    },
    {
      id: 'accusation',
      label: 'Trust / Accusation',
      color: 'orange',
      description: 'Dishonesty, infidelity, conspiracy, suspicion, manipulation, or blame expressions.',
      keywords: [
        'jhooth*', 'jhuth*', 'jhoot*', 'lie', 'lies', 'liar', 'fareb', 'cheat*',
        'dhokha', 'dhoka', 'dhokheba*', 'dga', 'dgabaz',
        'adultery', 'suspicious', 'shak', 'shakh', 'shanka', 'intuition',
        'sajis', 'sajish', 'shajis*', 'shaj', 'sadyantra*', 'shadyantra*', 'prapanch', 'conspiracy',
        'mukar', 'paltane', 'drama', 'drame baaz', 'dramabazi', 'natak', 'naatak', 'natakbazi', 'pakhandi',
        'badchalan', 'affair', 'setting', 'chakkar', 'lover', 'boyfriend',
        'dushri shadi', 'dushri ladki', 'dushri aurat', 'avaidh', 'abhaidh', 'asli wali',
        'jaal', 'jadu tona', 'kala jadu', 'vashikaran', 'tantrik', 'triya charitra',
        'spy', 'jasoos*', 'secret number', 'mic rakh', 'video call*', 'block',
        'brainwash', 'brain wash', 'emotional blackmail', 'victim card', 'blam', 'blame',
        'manmani', 'tanashahi', 'gaslight', 'kuchal',
        'galat', 'vishwas', 'viswas', 'trust', 'fake', 'betray*',
        'gadbad', 'wrong your side', 'kothe', 'mujra', 'raddi*', 'sota hai', 'so rha'
      ]
    },
    {
      id: 'family',
      label: 'Family / Personal',
      color: 'sky',
      description: 'Mentions of parents, in-laws, relatives, spouse roles, children, or counseling.',
      keywords: [
        'papa', 'father', 'baap', 'maa', 'mother', 'mummy', 'bahan', 'behen', 'sister', 'bhai', 'bhaiy*',
        'brother', 'didi', 'bua', 'fufa*', 'fufe', 'chacha', 'tau', 'mama', 'mami', 'dada', 'dadi', 'nana', 'nani',
        'saas*', 'saase', 'saans', 'nanad', 'nand', 'sasur*', 'sasural', 'maika', 'mayka', 'mayke',
        'bhabhi*', 'bhu', 'bhau', 'bhatij*', 'damad', 'jija',
        'parivaar', 'parivar', 'family', 'khandan', 'parvarish', 'parwarish', 'sanskar*', 'sankar',
        'vansh', 'purvaj', 'pitra', 'pitro', 'rishtedar*', 'ristedar*', 'blood relation',
        'patni', 'pati', 'biwi', 'wife', 'husband', 'ardhangini', 'suhag*',
        'bachcha', 'bachche', 'bachcho', 'beti*', 'beta', 'batiya', 'santan', 'aulad*', 'aulade',
        'baby', 'child', 'pregnant', 'pregnancy', 'garbhwati', 'delivery', 'honeymoon',
        'aurat', 'mard', 'admi', 'aadmi', 'ladka', 'ladki', 'ghar', 'gharwalo', 'rishta', 'rista',
        'counsellor', 'counselor', 'psychiatrist', 'psychologist'
      ]
    },
    {
      id: 'constructive',
      label: 'Calm / Constructive',
      color: 'teal',
      description: 'Polite, empathetic, conciliatory, or positive keywords (check context before interpreting).',
      keywords: [
        'sorry', 'please', 'thank', 'thanks', 'thankyou', 'maaf', 'pyar', 'pyaar', 'love', 'care',
        'respect', 'ijjat', 'izzat', 'garima', 'tameez', 'understand', 'understanding', 'samajh',
        'samjho', 'shanti', 'peace', 'help', 'support', 'emotional', 'intelligence', 'sabhyata',
        'insaniyat', 'trust', 'achha', 'achhe', 'achhi', 'good', 'great', 'hope', 'wish', 'bhagwan',
        'talk', 'meet', 'solve', 'solution', 'manage', 'agree', 'ok', 'okay', 'sure'
      ]
    }
  ];

  var REDACT_WORDS_EXTRA = [
    'rand', 'randi*', 'randdi*', 'raand*', 'randio*', 'randdio*',
    'chutiy*', 'chud', 'chuda', 'chudai', 'chudao', 'chudwao', 'chudwa*',
    'madarchod*', 'behenchod*', 'bhenchod*', 'bhosd*', 'bsdk', 'bkl', 'laud*', 'loda*', 'lund*',
    'rakhail*', 'vaishya*', 'veshya*', 'bhadu', 'bhadua', 'bhadue', 'bhadubo', 'bhaduy*', 'bhadw*', 'dalal*',
    'chamar*', 'achhut*', 'achhoot*', 'bhangi*', 'chuhra*', 'chuhda*',
    'hijda*', 'hizda*', 'chhakka*', 'chakka', 'chakke', 'chakko', 'napunsak*', 'namard*',
    'haram*', 'hram*', 'kutta*', 'kutte*', 'kutiya*', 'suar*', 'kamin*', 'kameen*',
    'bastard', 'bitch', 'asshole', 'fuck*', 'shit', 'raddi*', 'raddio*', 'raddiyo*',
    'kothe', 'badchal*', 'neech*', 'haiwan*'
  ];

  var ADVERSE_CATEGORY_IDS = ['profanity', 'slurs', 'abuse', 'threat'];

  function isAdverseCategory(id) {
    return ADVERSE_CATEGORY_IDS.indexOf(id) !== -1;
  }

  function roundPct1(num, den) {
    return den ? Math.round((num / den) * 1000) / 10 : 0;
  }

  function cloneCategories(categories) {
    return (categories || DEFAULT_CATEGORIES).map(function (c) {
      return {
        id: c.id,
        label: c.label,
        color: c.color,
        description: c.description || '',
        maskable: Boolean(c.maskable),
        keywords: (c.keywords || []).slice()
      };
    });
  }

  function escapeRegExp(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function compileKeywordMatchers(categories) {
    return categories.map(function (cat) {
      var patterns = (cat.keywords || []).map(function (kw) {
        var clean = String(kw || '').trim().toLowerCase();
        if (!clean) return null;
        var isPrefix = clean.slice(-1) === '*';
        var base = isPrefix ? clean.slice(0, -1) : clean;
        if (!base) return null;
        var escaped = escapeRegExp(base).replace(/\s+/g, '\\s+');
        var rxStr = isPrefix
          ? '(?:^|[^a-z0-9_])(' + escaped + '[a-z0-9_]*)(?=$|[^a-z0-9_])'
          : '(?:^|[^a-z0-9_])(' + escaped + ')(?=$|[^a-z0-9_])';
        return { raw: clean, regex: new RegExp(rxStr, 'gi') };
      }).filter(Boolean);

      return {
        id: cat.id,
        label: cat.label,
        color: cat.color,
        maskable: Boolean(cat.maskable),
        patterns: patterns
      };
    });
  }

  function matchCategoriesForText(text, compiledCategories) {
    var lower = String(text || '').toLowerCase();
    var hits = [];
    for (var i = 0; i < compiledCategories.length; i++) {
      var cat = compiledCategories[i];
      var matchedTerms = [];
      var seen = {};
      for (var p = 0; p < cat.patterns.length; p++) {
        var pat = cat.patterns[p];
        pat.regex.lastIndex = 0;
        var m;
        while ((m = pat.regex.exec(lower)) !== null) {
          var term = (m[1] || pat.raw).trim();
          if (term && !seen[term]) {
            seen[term] = true;
            matchedTerms.push(term);
          }
          if (pat.regex.lastIndex === m.index) pat.regex.lastIndex++;
        }
      }
      if (matchedTerms.length) {
        hits.push({
          id: cat.id,
          label: cat.label,
          color: cat.color,
          terms: matchedTerms,
          count: matchedTerms.length
        });
      }
    }
    return hits;
  }

  function extractEntities(text) {
    var s = String(text || '');
    var urls = [];
    var urlSeen = {};
    var urlRx = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/gi;
    var um;
    while ((um = urlRx.exec(s)) !== null) {
      var url = um[0].replace(/[.,;:!?)]+$/, '');
      if (!urlSeen[url]) {
        urlSeen[url] = true;
        var domain = url;
        try { domain = new URL(url).hostname.replace(/^www\./, ''); } catch (_e) {
          var dm = url.match(/^https?:\/\/([^/]+)/i);
          if (dm) domain = dm[1].replace(/^www\./, '');
        }
        urls.push({ url: url, domain: domain });
      }
    }

    var textNoUrls = s.replace(/https?:\/\/[^\s<>"{}|\\^`\[\]]+/gi, ' ');

    var phones = [];
    var phoneSeen = {};
    var phoneRx = /(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){9,11}\d/g;
    var pm;
    while ((pm = phoneRx.exec(textNoUrls)) !== null) {
      var rawP = pm[0].trim();
      var digits = rawP.replace(/\D/g, '');
      if (digits.length >= 10 && digits.length <= 13 && !phoneSeen[digits]) {
        phoneSeen[digits] = true;
        phones.push(rawP);
      }
    }

    var amounts = [];
    var amtSeen = {};
    var amtRx = /(?:₹|rs\.?|inr|\$)\s*\d[\d,.]*(?:\s*(?:k|lakh|lakhs|cr|crore|crores|hazar|hazaar|hzar|thousand))?|\b\d+(?:\.\d+)?\s*(?:ya|to|-|\/)\s*\d+(?:\.\d+)?\s*(?:lakh|lakhs|crore|crores|hazar|hazaar|hzar|k)\b|\b\d+(?:\.\d+)?\s*(?:k|lakh|lakhs|cr|crore|crores|hazar|hazaar|hzar|kodi|rupay|rupaye|rupati|thousand)\b/gi;
    var am;
    while ((am = amtRx.exec(textNoUrls)) !== null) {
      var amt = am[0].trim();
      var key = amt.toLowerCase();
      if (!amtSeen[key]) {
        amtSeen[key] = true;
        amounts.push(amt);
      }
    }

    var legalRefs = [];
    var refSeen = {};
    var refRx = /\b(?:section\s*\d+[a-z]?|(?:section\s*)?(?:498\s*a?|420|376|313|306|323|354|504|506)|dv\s*case|ipc\s*\d+[a-z]?|bns\s*\d+[a-z]?|crpc\s*\d+[a-z]?|fir\s*(?:no\.?)?\s*\d*)\b/gi;
    var rm;
    while ((rm = refRx.exec(textNoUrls)) !== null) {
      var ref = rm[0].trim();
      if (!ref || ref.toLowerCase() === 'fir') {
        if (ref.toLowerCase() !== 'fir') continue;
      }
      var rKey = ref.toLowerCase().replace(/\s+/g, '');
      if (!refSeen[rKey]) {
        refSeen[rKey] = true;
        legalRefs.push(ref);
      }
    }

    return {
      urls: urls,
      phones: phones,
      amounts: amounts,
      legalRefs: legalRefs
    };
  }

  function tokenize(text) {
    var clean = String(text || '')
      .replace(/https?:\/\/\S+/gi, ' ')
      .toLowerCase();
    var matches = clean.match(/[a-z][a-z'’]{1,}|[\u0900-\u097F]{2,}/g);
    return matches || [];
  }

  function formatDuration(ms) {
    if (!ms || ms < 0) return '0s';
    var totalSec = Math.round(ms / 1000);
    if (totalSec < 60) return totalSec + 's';
    var totalMin = Math.floor(totalSec / 60);
    var sec = totalSec % 60;
    if (totalMin < 60) return totalMin + 'm' + (sec ? ' ' + sec + 's' : '');
    var totalHr = Math.floor(totalMin / 60);
    var min = totalMin % 60;
    if (totalHr < 48) return totalHr + 'h' + (min ? ' ' + min + 'm' : '');
    var days = Math.floor(totalHr / 24);
    var remHr = totalHr % 24;
    return days + 'd' + (remHr ? ' ' + remHr + 'h' : '');
  }

  function median(values) {
    if (!values.length) return null;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function buildMaskers(options) {
    options = options || {};
    var maskPhones = Boolean(options.maskPhones);
    var maskNames = Boolean(options.maskNames);
    var maskHostile = Boolean(options.maskHostile);
    var hostileTerms = options.hostileTerms;
    if (!hostileTerms) {
      hostileTerms = [];
      DEFAULT_CATEGORIES.forEach(function (c) {
        if (c.maskable && Array.isArray(c.keywords)) {
          hostileTerms = hostileTerms.concat(c.keywords);
        }
      });
      hostileTerms = hostileTerms.concat(REDACT_WORDS_EXTRA);
    }

    var aliasMap = {};
    var aliasCounter = 0;

    function maskPhone(raw) {
      if (!maskPhones) return raw;
      var s = String(raw || '');
      if (!s) return s;
      var digits = s.replace(/\D/g, '');
      if (digits.length >= 6) {
        return s.slice(0, s.length - 6).replace(/\d/g, '•') + '••' + s.slice(-2);
      }
      return s.replace(/./g, '•');
    }

    function maskName(name) {
      if (!maskNames) return name;
      var key = String(name || 'Unknown');
      if (!aliasMap[key]) {
        aliasCounter++;
        var letter = String.fromCharCode(64 + ((aliasCounter - 1) % 26) + 1);
        aliasMap[key] = 'Contact ' + letter + (aliasCounter > 26 ? aliasCounter : '');
      }
      return aliasMap[key];
    }

    var hostileRx = null;
    if (maskHostile && hostileTerms.length) {
      var seenEsc = {};
      var escapedTerms = [];
      hostileTerms.forEach(function (t) {
        var clean = String(t || '').trim().toLowerCase();
        if (!clean || seenEsc[clean]) return;
        seenEsc[clean] = true;
        var isPref = clean.slice(-1) === '*';
        var base = escapeRegExp(isPref ? clean.slice(0, -1) : clean).replace(/\s+/g, '\\s+');
        escapedTerms.push(isPref ? base + '[a-z0-9_]*' : base);
      });
      escapedTerms.sort(function (a, b) { return b.length - a.length; });
      if (escapedTerms.length) {
        hostileRx = new RegExp('\\b(' + escapedTerms.join('|') + ')\\b', 'gi');
      }
    }

    function maskText(text) {
      var out = String(text || '');
      if (maskPhones) {
        out = out.replace(/(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){9,11}\d/g, function (m) {
          return m.replace(/\d(?=(?:.*\d){2})/g, '•');
        });
      }
      if (hostileRx) {
        hostileRx.lastIndex = 0;
        out = out.replace(hostileRx, function (word) {
          if (word.length <= 2) return '••';
          return word[0] + '•'.repeat(Math.min(word.length - 1, 5));
        });
      }
      return out;
    }

    return { maskPhone: maskPhone, maskName: maskName, maskText: maskText };
  }

  var DEFAULT_TIME_WINDOWS = {
    lateNightStart: 0,   // 00:00
    morningStart: 5,     // 05:00
    afternoonStart: 12,  // 12:00
    eveningStart: 17     // 17:00
  };

  function padHour(h) {
    return (h < 10 ? '0' : '') + h;
  }

  function isValidTimeWindows(w) {
    if (!w || typeof w !== 'object') return false;
    var vals = [w.lateNightStart, w.morningStart, w.afternoonStart, w.eveningStart];
    for (var i = 0; i < vals.length; i++) {
      var n = Number(vals[i]);
      if (!Number.isInteger(n) || n < 0 || n > 23) return false;
    }
    var ln = Number(w.lateNightStart);
    var dM = (Number(w.morningStart) - ln + 24) % 24;
    var dA = (Number(w.afternoonStart) - ln + 24) % 24;
    var dE = (Number(w.eveningStart) - ln + 24) % 24;
    return dM > 0 && dM < dA && dA < dE && dE < 24;
  }

  function normalizeTimeWindows(w) {
    if (!isValidTimeWindows(w)) {
      return {
        lateNightStart: DEFAULT_TIME_WINDOWS.lateNightStart,
        morningStart: DEFAULT_TIME_WINDOWS.morningStart,
        afternoonStart: DEFAULT_TIME_WINDOWS.afternoonStart,
        eveningStart: DEFAULT_TIME_WINDOWS.eveningStart
      };
    }
    return {
      lateNightStart: Number(w.lateNightStart),
      morningStart: Number(w.morningStart),
      afternoonStart: Number(w.afternoonStart),
      eveningStart: Number(w.eveningStart)
    };
  }

  function hourInRange(hour, start, end) {
    if (hour === null || hour === undefined || start === end) return false;
    if (start < end) return hour >= start && hour < end;
    return hour >= start || hour < end;
  }

  function getTimeWindowDefs(windows) {
    var w = normalizeTimeWindows(windows);
    function fmtEnd(start, end) {
      return end === 0 && start > 0 ? '24' : padHour(end);
    }
    return [
      {
        id: 'latenight',
        label: 'Late Night',
        start: w.lateNightStart,
        end: w.morningStart,
        color: 'indigo',
        shortRange: padHour(w.lateNightStart) + '–' + fmtEnd(w.lateNightStart, w.morningStart),
        rangeLabel: padHour(w.lateNightStart) + ':00–' + fmtEnd(w.lateNightStart, w.morningStart) + ':00'
      },
      {
        id: 'morning',
        label: 'Morning',
        start: w.morningStart,
        end: w.afternoonStart,
        color: 'amber',
        shortRange: padHour(w.morningStart) + '–' + fmtEnd(w.morningStart, w.afternoonStart),
        rangeLabel: padHour(w.morningStart) + ':00–' + fmtEnd(w.morningStart, w.afternoonStart) + ':00'
      },
      {
        id: 'afternoon',
        label: 'Afternoon',
        start: w.afternoonStart,
        end: w.eveningStart,
        color: 'sky',
        shortRange: padHour(w.afternoonStart) + '–' + fmtEnd(w.afternoonStart, w.eveningStart),
        rangeLabel: padHour(w.afternoonStart) + ':00–' + fmtEnd(w.afternoonStart, w.eveningStart) + ':00'
      },
      {
        id: 'evening',
        label: 'Evening',
        start: w.eveningStart,
        end: w.lateNightStart,
        color: 'violet',
        shortRange: padHour(w.eveningStart) + '–' + fmtEnd(w.eveningStart, w.lateNightStart),
        rangeLabel: padHour(w.eveningStart) + ':00–' + fmtEnd(w.eveningStart, w.lateNightStart) + ':00'
      }
    ];
  }

  function classifyHour(hour, windows) {
    if (hour === null || hour === undefined) return null;
    var defs = getTimeWindowDefs(windows);
    for (var i = 0; i < defs.length; i++) {
      if (hourInRange(hour, defs[i].start, defs[i].end)) return defs[i].id;
    }
    return null;
  }

  /**
   * Computes complete analytics for an array of parsed SMS messages.
   */
  function analyzeMessages(messages, options) {
    options = options || {};
    var sessionGapMin = Number(options.sessionGapMinutes) || 60;
    var sessionGapMs = sessionGapMin * 60 * 1000;
    var burstMinCount = Number(options.burstMinCount) || 5;
    var burstWindowSec = Number(options.burstWindowSeconds) || 120;
    var burstWindowMs = burstWindowSec * 1000;
    var excludeStopwords = options.excludeStopwords !== false;
    var customStopwords = options.customStopwords || [];
    var minWordLen = Number(options.minWordLength) || 3;
    var timeWindows = normalizeTimeWindows(options.timeWindows);
    var timeWindowDefs = getTimeWindowDefs(timeWindows);
    var timeWindowMap = {};
    var timeOfDay = timeWindowDefs.map(function (def) {
      var bucket = {
        id: def.id,
        label: def.label,
        start: def.start,
        end: def.end,
        shortRange: def.shortRange,
        rangeLabel: def.rangeLabel,
        color: def.color,
        received: 0,
        sent: 0,
        alerts: 0,
        textCount: 0,
        total: 0,
        burstCount: 0,
        burstMessages: 0,
        pct: 0,
        receivedPct: 0,
        sentPct: 0
      };
      timeWindowMap[def.id] = bucket;
      return bucket;
    });
    var categories = cloneCategories(options.categories || DEFAULT_CATEGORIES);
    var compiled = compileKeywordMatchers(categories);

    var stopwordSet = {};
    DEFAULT_STOPWORDS.forEach(function (w) { stopwordSet[w.toLowerCase()] = true; });
    customStopwords.forEach(function (w) {
      var c = String(w || '').trim().toLowerCase();
      if (c) stopwordSet[c] = true;
    });

    // Per-message analysis
    var messageMeta = {};
    var categoryTotals = {};
    categories.forEach(function (c) {
      categoryTotals[c.id] = {
        id: c.id,
        label: c.label,
        color: c.color,
        description: c.description,
        isAdverse: isAdverseCategory(c.id),
        count: 0,
        received: 0,
        sent: 0,
        other: 0
      };
    });

    var dailyMap = {};
    var hourly = [];
    for (var h = 0; h < 24; h++) {
      hourly.push({ hour: h, label: (h < 10 ? '0' : '') + h + ':00', received: 0, sent: 0, alerts: 0, total: 0 });
    }

    var heatmap = []; // [weekday][hour]
    for (var wd = 0; wd < 7; wd++) {
      var row = [];
      for (var hr = 0; hr < 24; hr++) row.push({ weekday: wd, hour: hr, received: 0, sent: 0, alerts: 0, total: 0 });
      heatmap.push(row);
    }

    var wordCounts = {};
    var bigramCounts = {};
    var allUrls = [];
    var allAmounts = [];
    var allLegalRefs = [];
    var allPhones = [];
    var allAlerts = [];
    var threadMap = {};

    var receivedCount = 0;
    var sentCount = 0;
    var otherDirCount = 0;
    var alertMsgCount = 0;
    var missedCallsTotal = 0;
    var multilineCount = 0;
    var lateNightCount = 0;
    var flaggedMessageCount = 0;
    var receivedFlaggedCount = 0;
    var sentFlaggedCount = 0;
    var otherFlaggedCount = 0;
    var receivedAdverseCount = 0;
    var sentAdverseCount = 0;
    var otherAdverseCount = 0;
    var urlMessageCount = 0;

    var lengthBuckets = [
      { key: '1-20', label: '1–20 chars', min: 1, max: 20, count: 0 },
      { key: '21-60', label: '21–60 chars', min: 21, max: 60, count: 0 },
      { key: '61-140', label: '61–140 chars', min: 61, max: 140, count: 0 },
      { key: '141-300', label: '141–300 chars', min: 141, max: 300, count: 0 },
      { key: '301+', label: '301+ chars', min: 301, max: Infinity, count: 0 }
    ];

    var replyTimesReceived = [];
    var replyTimesSent = [];

    var sorted = messages.slice().sort(function (a, b) {
      var ta = a.timestamp !== null ? a.timestamp : Infinity;
      var tb = b.timestamp !== null ? b.timestamp : Infinity;
      if (ta !== tb) return ta - tb;
      return a.index - b.index;
    });

    var prevNonAlertByThread = {};
    var prevTimestampOverall = null;

    sorted.forEach(function (m) {
      var isAlert = m.isAlert;
      var entities = extractEntities(m.content);
      var cats = isAlert ? [] : matchCategoriesForText(m.content, compiled);

      var gapFromPrevMs = (prevTimestampOverall !== null && m.timestamp !== null)
        ? m.timestamp - prevTimestampOverall
        : null;
      if (m.timestamp !== null) prevTimestampOverall = m.timestamp;

      var timeBand = classifyHour(m.hour, timeWindows);
      var isLateNight = timeBand === 'latenight';
      var isUrlMsg = entities.urls.length > 0;

      var hasAdverse = cats.some(function (c) { return isAdverseCategory(c.id); });

      messageMeta[m.id] = {
        categories: cats,
        entities: entities,
        isFlagged: cats.length > 0,
        isAdverse: hasAdverse,
        timeOfDay: timeBand,
        isLateNight: isLateNight,
        hasUrl: isUrlMsg,
        gapFromPrevMs: gapFromPrevMs,
        sessionId: null,
        burstId: null,
        burstNumber: null,
        inBurst: false
      };

      // Thread aggregation
      var tKey = m.threadKey;
      if (!threadMap[tKey]) {
        threadMap[tKey] = {
          threadKey: tKey,
          label: m.threadLabel,
          phoneDisplay: m.phoneDisplay,
          rawPhones: {},
          total: 0,
          textMessages: 0,
          received: 0,
          sent: 0,
          alerts: 0,
          missedCalls: 0,
          flagged: 0,
          receivedFlagged: 0,
          sentFlagged: 0,
          receivedAdverse: 0,
          sentAdverse: 0,
          urls: 0,
          lateNight: 0,
          firstTs: m.timestamp,
          lastTs: m.timestamp,
          firstDate: m.displayDate,
          lastDate: m.displayDate
        };
      }
      var th = threadMap[tKey];
      th.total++;
      if (m.rawPhone) th.rawPhones[m.rawPhone] = true;
      if (m.timestamp !== null) {
        if (th.firstTs === null || m.timestamp < th.firstTs) {
          th.firstTs = m.timestamp;
          th.firstDate = m.displayDate;
        }
        if (th.lastTs === null || m.timestamp > th.lastTs) {
          th.lastTs = m.timestamp;
          th.lastDate = m.displayDate;
        }
      }

      if (isAlert) {
        alertMsgCount++;
        th.alerts++;
        var mc = (m.alert && m.alert.count) || 1;
        missedCallsTotal += mc;
        th.missedCalls += mc;
        allAlerts.push({
          msgId: m.id,
          index: m.index,
          displayDateTime: m.displayDateTime,
          dateKey: m.dateKey,
          timestamp: m.timestamp,
          threadKey: m.threadKey,
          threadLabel: m.threadLabel,
          carrier: m.alert.carrier,
          count: mc,
          fromNumber: m.alert.fromNumber,
          lastCallTime: m.alert.lastCallTime,
          lastCallDate: m.alert.lastCallDate
        });
      } else {
        th.textMessages++;
        if (m.direction === 'Received') {
          receivedCount++;
          th.received++;
        } else if (m.direction === 'Sent') {
          sentCount++;
          th.sent++;
        } else {
          otherDirCount++;
        }

        if (m.isMultiline) multilineCount++;
        if (isLateNight) {
          lateNightCount++;
          th.lateNight++;
        }
        if (isUrlMsg) {
          urlMessageCount++;
          th.urls++;
        }
        if (cats.length) {
          flaggedMessageCount++;
          th.flagged++;
          if (m.direction === 'Received') {
            receivedFlaggedCount++;
            th.receivedFlagged++;
          } else if (m.direction === 'Sent') {
            sentFlaggedCount++;
            th.sentFlagged++;
          } else {
            otherFlaggedCount++;
          }
          if (hasAdverse) {
            if (m.direction === 'Received') {
              receivedAdverseCount++;
              th.receivedAdverse++;
            } else if (m.direction === 'Sent') {
              sentAdverseCount++;
              th.sentAdverse++;
            } else {
              otherAdverseCount++;
            }
          }
          cats.forEach(function (c) {
            var bucket = categoryTotals[c.id];
            if (!bucket) return;
            bucket.count++;
            if (m.direction === 'Received') bucket.received++;
            else if (m.direction === 'Sent') bucket.sent++;
            else bucket.other++;
          });
        }

        // Length buckets
        for (var bi = 0; bi < lengthBuckets.length; bi++) {
          var bk = lengthBuckets[bi];
          if (m.charCount >= bk.min && m.charCount <= bk.max) {
            bk.count++;
            break;
          }
        }

        // Reply latency (only across direction switches within 24h)
        var prevT = prevNonAlertByThread[tKey];
        if (prevT && m.timestamp !== null && prevT.timestamp !== null && prevT.direction !== m.direction) {
          var delta = m.timestamp - prevT.timestamp;
          if (delta >= 0 && delta <= 24 * 60 * 60 * 1000) {
            if (m.direction === 'Sent') replyTimesSent.push(delta);
            else if (m.direction === 'Received') replyTimesReceived.push(delta);
          }
        }
        prevNonAlertByThread[tKey] = m;

        // Word & bigram frequency (excluding URLs & carrier alerts)
        var tokens = tokenize(m.content);
        var filteredTokens = tokens.filter(function (tok) {
          if (tok.length < minWordLen) return false;
          if (excludeStopwords && stopwordSet[tok]) return false;
          return true;
        });
        filteredTokens.forEach(function (tok) {
          wordCounts[tok] = (wordCounts[tok] || 0) + 1;
        });
        for (var ti = 0; ti < filteredTokens.length - 1; ti++) {
          var bg = filteredTokens[ti] + ' ' + filteredTokens[ti + 1];
          bigramCounts[bg] = (bigramCounts[bg] || 0) + 1;
        }
      }

      // Extracted entities
      entities.urls.forEach(function (u) {
        allUrls.push({ msgId: m.id, index: m.index, displayDateTime: m.displayDateTime, direction: m.direction, threadLabel: m.threadLabel, url: u.url, domain: u.domain });
      });
      entities.amounts.forEach(function (a) {
        allAmounts.push({ msgId: m.id, index: m.index, displayDateTime: m.displayDateTime, direction: m.direction, threadLabel: m.threadLabel, value: a, snippet: m.content.slice(0, 120) });
      });
      entities.legalRefs.forEach(function (r) {
        allLegalRefs.push({ msgId: m.id, index: m.index, displayDateTime: m.displayDateTime, direction: m.direction, threadLabel: m.threadLabel, value: r, snippet: m.content.slice(0, 120) });
      });
      entities.phones.forEach(function (p) {
        if (!isAlert) {
          allPhones.push({ msgId: m.id, index: m.index, displayDateTime: m.displayDateTime, direction: m.direction, threadLabel: m.threadLabel, value: p });
        }
      });

      // Daily, hourly, time-of-day & heatmap aggregations
      if (m.dateKey && m.dateKey !== 'unknown') {
        if (!dailyMap[m.dateKey]) {
          dailyMap[m.dateKey] = { dateKey: m.dateKey, displayShortDate: m.displayShortDate, displayDate: m.displayDate, received: 0, sent: 0, alerts: 0, missedCalls: 0, flagged: 0, bursts: 0, burstMessages: 0, total: 0 };
        }
        var dRow = dailyMap[m.dateKey];
        dRow.total++;
        if (isAlert) {
          dRow.alerts++;
          dRow.missedCalls += (m.alert && m.alert.count) || 1;
        } else if (m.direction === 'Sent') {
          dRow.sent++;
        } else {
          dRow.received++;
        }
        if (!isAlert && cats.length) dRow.flagged++;
      }

      if (timeBand && timeWindowMap[timeBand]) {
        var tod = timeWindowMap[timeBand];
        tod.total++;
        if (isAlert) tod.alerts++;
        else {
          tod.textCount++;
          if (m.direction === 'Sent') tod.sent++;
          else tod.received++;
        }
      }

      if (m.hour !== null) {
        var hBin = hourly[m.hour];
        hBin.total++;
        if (isAlert) hBin.alerts++;
        else if (m.direction === 'Sent') hBin.sent++;
        else hBin.received++;

        if (m.weekday !== null) {
          var cell = heatmap[m.weekday][m.hour];
          cell.total++;
          if (isAlert) cell.alerts++;
          else if (m.direction === 'Sent') cell.sent++;
          else cell.received++;
        }
      }
    });

    // Build Sessions (grouped by configurable gap across text messages, alerts attach if inside or form own marker)
    var sessions = [];
    var currentSession = null;
    sorted.forEach(function (m) {
      if (m.timestamp === null) return;
      var sameThread = currentSession && currentSession.threadKey === m.threadKey;
      var gap = currentSession ? m.timestamp - currentSession.endTs : Infinity;
      var shouldSplit = !currentSession || !sameThread || gap > sessionGapMs;

      // Keep isolated carrier alerts separated if they aren't right next to a conversation
      if (m.isAlert && currentSession && gap > 15 * 60 * 1000) {
        shouldSplit = true;
      }
      if (currentSession && currentSession.onlyAlerts && !m.isAlert && gap > 15 * 60 * 1000) {
        shouldSplit = true;
      }

      if (shouldSplit) {
        var prevGap = currentSession && currentSession.threadKey === m.threadKey
          ? m.timestamp - currentSession.endTs
          : null;
        currentSession = {
          id: 'sess-' + (sessions.length + 1),
          number: sessions.length + 1,
          threadKey: m.threadKey,
          threadLabel: m.threadLabel,
          startTs: m.timestamp,
          endTs: m.timestamp,
          startDateKey: m.dateKey,
          startDisplay: m.displayDate + ', ' + m.displayTime,
          endDisplay: m.displayDate + ', ' + m.displayTime,
          startTime: m.displayTime,
          endTime: m.displayTime,
          startMsgId: m.id,
          endMsgId: m.id,
          startIndex: m.index,
          endIndex: m.index,
          total: 0,
          textCount: 0,
          received: 0,
          sent: 0,
          alerts: 0,
          missedCalls: 0,
          flagged: 0,
          onlyAlerts: true,
          initiator: m.isAlert ? 'Carrier Alert' : m.direction,
          gapSincePrevMs: prevGap,
          durationMs: 0,
          topCategories: {},
          startHour: m.hour,
          timeOfDay: classifyHour(m.hour, timeWindows),
          hasBurst: false,
          burstCount: 0,
          maxBurstRate: 0
        };
        sessions.push(currentSession);
      }

      currentSession.endTs = m.timestamp;
      currentSession.endDisplay = m.displayDate + ', ' + m.displayTime;
      currentSession.endTime = m.displayTime;
      currentSession.endMsgId = m.id;
      currentSession.endIndex = m.index;
      currentSession.durationMs = Math.max(0, currentSession.endTs - currentSession.startTs);
      currentSession.total++;
      if (m.isAlert) {
        currentSession.alerts++;
        currentSession.missedCalls += (m.alert && m.alert.count) || 1;
      } else {
        currentSession.onlyAlerts = false;
        currentSession.textCount++;
        if (m.direction === 'Sent') currentSession.sent++;
        else currentSession.received++;
        var meta = messageMeta[m.id];
        if (meta && meta.isFlagged) {
          currentSession.flagged++;
          meta.categories.forEach(function (c) {
            currentSession.topCategories[c.label] = (currentSession.topCategories[c.label] || 0) + 1;
          });
        }
      }
      messageMeta[m.id].sessionId = currentSession.id;
    });

    sessions.forEach(function (s) {
      s.categoryList = Object.keys(s.topCategories)
        .sort(function (a, b) { return s.topCategories[b] - s.topCategories[a]; })
        .slice(0, 3);
      s.durationLabel = formatDuration(s.durationMs);
      s.gapLabel = s.gapSincePrevMs !== null ? formatDuration(s.gapSincePrevMs) : '—';
      s.oneSided = s.textCount >= 3 && (s.sent === 0 || s.received === 0);
      var sTod = s.timeOfDay && timeWindowMap[s.timeOfDay];
      s.timeOfDayLabel = sTod ? sTod.label : '';
    });

    // Rapid-Fire Burst Detection (sliding window over non-alert messages per thread)
    var bursts = [];
    var burstMessageCount = 0;
    var nonAlertMsgs = sorted.filter(function (m) { return !m.isAlert && m.timestamp !== null; });
    var byThread = {};
    nonAlertMsgs.forEach(function (m) {
      if (!byThread[m.threadKey]) byThread[m.threadKey] = [];
      byThread[m.threadKey].push(m);
    });

    Object.keys(byThread).forEach(function (tKey) {
      var list = byThread[tKey];
      var i = 0;
      while (i < list.length) {
        var j = i;
        while (j + 1 < list.length && list[j + 1].timestamp - list[j].timestamp <= burstWindowMs) {
          j++;
        }
        var count = j - i + 1;
        if (count >= burstMinCount) {
          var first = list[i];
          var last = list[j];
          var spanMs = Math.max(1000, last.timestamp - first.timestamp);
          var perMin = Math.round((count / (spanMs / 60000)) * 10) / 10;
          var burstId = 'burst-' + (bursts.length + 1);
          var sameSecClusters = 0;
          for (var k = i; k < j; k++) {
            if (list[k + 1].timestamp - list[k].timestamp <= 1000) sameSecClusters++;
          }
          var possibleBatchDelivery = sameSecClusters >= 4;

          var bSent = 0, bRecv = 0;
          var msgIds = [];
          var bCatMap = {};
          var bRecvAdv = 0;
          var bSentAdv = 0;
          var bRecvFlag = 0;
          var bSentFlag = 0;
          for (var mIdx = i; mIdx <= j; mIdx++) {
            var bm = list[mIdx];
            msgIds.push(bm.id);
            messageMeta[bm.id].burstId = burstId;
            messageMeta[bm.id].inBurst = true;
            burstMessageCount++;
            if (bm.direction === 'Sent') bSent++;
            else bRecv++;
            if (bm.dateKey && dailyMap[bm.dateKey]) dailyMap[bm.dateKey].burstMessages++;
            var mTod = messageMeta[bm.id].timeOfDay;
            if (mTod && timeWindowMap[mTod]) timeWindowMap[mTod].burstMessages++;
            var bmMeta = messageMeta[bm.id];
            var bCats = bmMeta.categories || [];
            if (bCats.length) {
              if (bm.direction === 'Sent') bSentFlag++;
              else if (bm.direction === 'Received') bRecvFlag++;
            }
            if (bmMeta.isAdverse) {
              if (bm.direction === 'Sent') bSentAdv++;
              else if (bm.direction === 'Received') bRecvAdv++;
            }
            bCats.forEach(function (c) {
              if (!bCatMap[c.id]) bCatMap[c.id] = { id: c.id, label: c.label, color: c.color, count: 0, received: 0, sent: 0 };
              bCatMap[c.id].count++;
              if (bm.direction === 'Sent') bCatMap[c.id].sent++;
              else if (bm.direction === 'Received') bCatMap[c.id].received++;
            });
          }
          var bCategoryList = Object.keys(bCatMap)
            .map(function (cid) { return bCatMap[cid]; })
            .sort(function (a, b) { return b.count - a.count; });

          var gapBeforeMs = i > 0 ? Math.max(0, first.timestamp - list[i - 1].timestamp) : null;
          var ctxBeforeIds = [];
          for (var bi = Math.max(0, i - 3); bi < i; bi++) ctxBeforeIds.push(list[bi].id);
          var ctxAfterIds = [];
          for (var ai = j + 1; ai <= Math.min(list.length - 1, j + 3); ai++) ctxAfterIds.push(list[ai].id);

          if (first.dateKey && dailyMap[first.dateKey]) dailyMap[first.dateKey].bursts++;

          var bTod = classifyHour(first.hour, timeWindows);
          if (bTod && timeWindowMap[bTod]) timeWindowMap[bTod].burstCount++;

          var sessId = messageMeta[first.id].sessionId;
          var sessObj = sessions.find(function (sx) { return sx.id === sessId; });
          if (sessObj) {
            sessObj.hasBurst = true;
            sessObj.burstCount++;
            if (perMin > sessObj.maxBurstRate) sessObj.maxBurstRate = perMin;
          }

          bursts.push({
            id: burstId,
            number: 0,
            threadKey: tKey,
            threadLabel: first.threadLabel,
            startMsgId: first.id,
            endMsgId: last.id,
            startIndex: first.index,
            endIndex: last.index,
            startTs: first.timestamp,
            endTs: last.timestamp,
            startHour: first.hour,
            startTime: first.displayTime,
            endTime: last.displayTime,
            dateDisplay: first.displayDate,
            startDisplay: first.displayDate + ', ' + first.displayTime,
            endDisplay: last.displayTime,
            dateKey: first.dateKey,
            timeOfDay: bTod,
            timeOfDayLabel: (bTod && timeWindowMap[bTod]) ? timeWindowMap[bTod].label : '',
            sampleText: first.content.replace(/\s+/g, ' ').trim().slice(0, 90),
            msgIds: msgIds,
            contextBeforeIds: ctxBeforeIds,
            contextAfterIds: ctxAfterIds,
            gapBeforeMs: gapBeforeMs,
            gapBeforeLabel: gapBeforeMs !== null ? formatDuration(gapBeforeMs) : 'Start of thread',
            sameSecPairs: sameSecClusters,
            oneSided: bSent === 0 || bRecv === 0,
            categories: bCategoryList,
            isFlagged: bCategoryList.length > 0,
            isAdverse: (bRecvAdv + bSentAdv) > 0,
            receivedFlagged: bRecvFlag,
            sentFlagged: bSentFlag,
            receivedAdverse: bRecvAdv,
            sentAdverse: bSentAdv,
            count: count,
            received: bRecv,
            sent: bSent,
            spanMs: last.timestamp - first.timestamp,
            spanLabel: formatDuration(last.timestamp - first.timestamp),
            ratePerMin: perMin,
            possibleBatchDelivery: possibleBatchDelivery
          });
          i = j + 1;
        } else {
          i++;
        }
      }
    });

    // Sort bursts chronologically so #1, #2, ... match timeline order
    bursts.sort(function (a, b) { return a.startTs - b.startTs; });
    bursts.forEach(function (b, idx) {
      b.number = idx + 1;
      b.msgIds.forEach(function (mid) {
        if (messageMeta[mid]) messageMeta[mid].burstNumber = b.number;
      });
    });

    var peakBurst = bursts.reduce(function (best, b) {
      return (!best || b.count > best.count) ? b : best;
    }, null);

    // Longest silence gaps (same thread, across all sorted messages)
    var gaps = [];
    var prevByThreadAll = {};
    sorted.forEach(function (m) {
      if (m.timestamp === null) return;
      var p = prevByThreadAll[m.threadKey];
      if (p && p.timestamp !== null) {
        var g = m.timestamp - p.timestamp;
        if (g >= 6 * 60 * 60 * 1000) {
          gaps.push({
            threadKey: m.threadKey,
            threadLabel: m.threadLabel,
            fromDisplay: p.displayDate + ', ' + p.displayTime,
            toDisplay: m.displayDate + ', ' + m.displayTime,
            durationMs: g,
            durationLabel: formatDuration(g),
            afterMsgId: m.id,
            afterIndex: m.index
          });
        }
      }
      prevByThreadAll[m.threadKey] = m;
    });
    gaps.sort(function (a, b) { return b.durationMs - a.durationMs; });

    // Daily sorted array + streaks
    var daily = Object.keys(dailyMap).sort().map(function (k) { return dailyMap[k]; });
    var longestStreak = 0;
    var curStreak = 0;
    var prevDayMs = null;
    daily.forEach(function (d) {
      var parts = d.dateKey.split('-');
      var curMs = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getTime();
      if (prevDayMs !== null && Math.round((curMs - prevDayMs) / 86400000) === 1) {
        curStreak++;
      } else {
        curStreak = 1;
      }
      if (curStreak > longestStreak) longestStreak = curStreak;
      prevDayMs = curMs;
    });

    var topWords = Object.keys(wordCounts)
      .map(function (w) { return { word: w, count: wordCounts[w] }; })
      .sort(function (a, b) { return b.count - a.count || a.word.localeCompare(b.word); })
      .slice(0, 60);

    var topBigrams = Object.keys(bigramCounts)
      .filter(function (bg) { return bigramCounts[bg] >= 2; })
      .map(function (bg) { return { phrase: bg, count: bigramCounts[bg] }; })
      .sort(function (a, b) { return b.count - a.count || a.phrase.localeCompare(b.phrase); })
      .slice(0, 30);

    var categoryList = Object.keys(categoryTotals)
      .map(function (id) {
        var c = categoryTotals[id];
        c.receivedPct = roundPct1(c.received, receivedCount);
        c.sentPct = roundPct1(c.sent, sentCount);
        c.receivedShare = c.count ? Math.round((c.received / c.count) * 100) : 0;
        c.sentShare = c.count ? Math.round((c.sent / c.count) * 100) : 0;
        return c;
      })
      .sort(function (a, b) { return b.count - a.count; });

    var directionalSummary = {
      adverseCategoryIds: ADVERSE_CATEGORY_IDS.slice(),
      receivedText: receivedCount,
      sentText: sentCount,
      otherText: otherDirCount,
      receivedFlagged: receivedFlaggedCount,
      sentFlagged: sentFlaggedCount,
      otherFlagged: otherFlaggedCount,
      receivedFlaggedPct: roundPct1(receivedFlaggedCount, receivedCount),
      sentFlaggedPct: roundPct1(sentFlaggedCount, sentCount),
      receivedAdverse: receivedAdverseCount,
      sentAdverse: sentAdverseCount,
      otherAdverse: otherAdverseCount,
      adverseTotal: receivedAdverseCount + sentAdverseCount + otherAdverseCount,
      receivedAdversePct: roundPct1(receivedAdverseCount, receivedCount),
      sentAdversePct: roundPct1(sentAdverseCount, sentCount),
      categories: categoryList.slice().sort(function (a, b) {
        if (a.isAdverse !== b.isAdverse) return a.isAdverse ? -1 : 1;
        return b.count - a.count;
      })
    };

    var threads = Object.keys(threadMap).map(function (k) {
      var t = threadMap[k];
      t.rawPhoneList = Object.keys(t.rawPhones);
      t.receivedPct = t.textMessages ? Math.round((t.received / t.textMessages) * 100) : 0;
      t.sentPct = t.textMessages ? Math.round((t.sent / t.textMessages) * 100) : 0;
      return t;
    }).sort(function (a, b) { return b.total - a.total; });

    var firstMsg = sorted.find(function (m) { return m.timestamp !== null; }) || sorted[0];
    var lastMsg = null;
    for (var li = sorted.length - 1; li >= 0; li--) {
      if (sorted[li].timestamp !== null) { lastMsg = sorted[li]; break; }
    }
    if (!lastMsg) lastMsg = sorted[sorted.length - 1];

    var textTotal = receivedCount + sentCount + otherDirCount;
    timeOfDay.forEach(function (tod) {
      tod.pct = textTotal ? Math.round((tod.textCount / textTotal) * 100) : 0;
      tod.receivedPct = tod.textCount ? Math.round((tod.received / tod.textCount) * 100) : 0;
      tod.sentPct = tod.textCount ? Math.round((tod.sent / tod.textCount) * 100) : 0;
    });
    var peakTimeWindow = timeOfDay.reduce(function (best, tod) {
      return (!best || tod.textCount > best.textCount) ? tod : best;
    }, null);
    var lateNightDef = timeWindowMap.latenight;

    var spanDays = (firstMsg && lastMsg && firstMsg.timestamp !== null && lastMsg.timestamp !== null)
      ? Math.max(1, Math.round((lastMsg.timestamp - firstMsg.timestamp) / 86400000) + 1)
      : 0;

    return {
      summary: {
        totalRecords: sorted.length,
        textMessages: textTotal,
        receivedCount: receivedCount,
        sentCount: sentCount,
        otherDirCount: otherDirCount,
        receivedPct: textTotal ? Math.round((receivedCount / textTotal) * 100) : 0,
        sentPct: textTotal ? Math.round((sentCount / textTotal) * 100) : 0,
        alertMessages: alertMsgCount,
        missedCallsTotal: missedCallsTotal,
        multilineCount: multilineCount,
        lateNightCount: lateNightCount,
        lateNightPct: textTotal ? Math.round((lateNightCount / textTotal) * 100) : 0,
        lateNightLabel: lateNightDef ? lateNightDef.shortRange : '00–05',
        peakTimeWindow: peakTimeWindow && peakTimeWindow.textCount > 0 ? peakTimeWindow : null,
        flaggedCount: flaggedMessageCount,
        flaggedPct: textTotal ? Math.round((flaggedMessageCount / textTotal) * 100) : 0,
        adverseCount: directionalSummary.adverseTotal,
        receivedAdverseCount: receivedAdverseCount,
        sentAdverseCount: sentAdverseCount,
        urlCount: allUrls.length,
        urlMessageCount: urlMessageCount,
        activeDays: daily.length,
        spanDays: spanDays,
        longestStreak: longestStreak,
        sessionCount: sessions.length,
        burstCount: bursts.length,
        burstMessageCount: burstMessageCount,
        burstMessagePct: textTotal ? Math.round((burstMessageCount / textTotal) * 100) : 0,
        peakBurst: peakBurst,
        longestGap: gaps[0] || null,
        threadCount: threads.length,
        firstDate: firstMsg ? firstMsg.displayDate : '—',
        lastDate: lastMsg ? lastMsg.displayDate : '—',
        medianReplySentMs: median(replyTimesSent),
        medianReplyReceivedMs: median(replyTimesReceived),
        medianReplySentLabel: replyTimesSent.length ? formatDuration(median(replyTimesSent)) : '—',
        medianReplyReceivedLabel: replyTimesReceived.length ? formatDuration(median(replyTimesReceived)) : '—',
        avgChars: textTotal ? Math.round(nonAlertMsgs.reduce(function (s, m) { return s + m.charCount; }, 0) / textTotal) : 0
      },
      messageMeta: messageMeta,
      daily: daily,
      hourly: hourly,
      timeOfDay: timeOfDay,
      timeWindowDefs: timeWindowDefs,
      heatmap: heatmap,
      categories: categoryList,
      categoryDefs: categories,
      directionalSummary: directionalSummary,
      topWords: topWords,
      topBigrams: topBigrams,
      lengthBuckets: lengthBuckets,
      sessions: sessions,
      bursts: bursts,
      gaps: gaps.slice(0, 12),
      threads: threads,
      extracts: {
        urls: allUrls,
        alerts: allAlerts,
        amounts: allAmounts,
        legalRefs: allLegalRefs,
        phones: allPhones
      },
      stopwordsCount: Object.keys(stopwordSet).length,
      config: {
        sessionGapMinutes: sessionGapMin,
        burstMinCount: burstMinCount,
        burstWindowSeconds: burstWindowSec,
        excludeStopwords: excludeStopwords,
        minWordLength: minWordLen,
        timeWindows: timeWindows
      }
    };
  }

  root.SMSAnalyzer = {
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    ADVERSE_CATEGORY_IDS: ADVERSE_CATEGORY_IDS,
    DEFAULT_STOPWORDS: DEFAULT_STOPWORDS,
    DEFAULT_TIME_WINDOWS: DEFAULT_TIME_WINDOWS,
    REDACT_WORDS_EXTRA: REDACT_WORDS_EXTRA,
    cloneCategories: cloneCategories,
    isValidTimeWindows: isValidTimeWindows,
    normalizeTimeWindows: normalizeTimeWindows,
    getTimeWindowDefs: getTimeWindowDefs,
    classifyHour: classifyHour,
    hourInRange: hourInRange,
    analyzeMessages: analyzeMessages,
    extractEntities: extractEntities,
    tokenize: tokenize,
    buildMaskers: buildMaskers,
    formatDuration: formatDuration
  };
})(typeof window !== 'undefined' ? window : globalThis);
