// Junior Golf Passport original state stamp series. Coordinates use a 200 × 200 die.
(function () {
  "use strict";
  const ink="#103c38", milk="#fff4cf", gold="#ffbc43", red="#ea5645", leaf="#5aac5c",
    blue="#247eac", ice="#97e3ed", violet="#69529f", brown="#aa562c", pink="#fd9da2";
  const path=(d,f="none",s=ink,w=3.5)=>'<path d="'+d+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'"/>';
  const dot=(x,y,r,f,s=ink,w=3)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'"/>';
  const line=(d,s=ink,w=3)=>path(d,"none",s,w);
  const turn=(n,art,x=100,y=100)=>'<g transform="rotate('+n+' '+x+' '+y+')">'+art+'</g>';
  const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
  const star=(x,y,r,f=gold,s=ink,w=3)=>path(Array.from({length:10},(_,i)=>{
    const a=i*Math.PI/5, b=r*(i%2?0.46:1);
    return (i?"L":"M")+Math.round(x+Math.sin(a)*b)+" "+Math.round(y-Math.cos(a)*b);
  }).join("")+"Z",f,s,w);
  const pine=(x,y,h)=>path("M"+x+" "+(y-h)+"l"+(-h*.23)+" "+(h*.48)+"h"+(h*.11)+"l"+(-h*.2)+" "+(h*.41)+"h"+(h*.27)+"v"+(h*.12)+"h"+(h*.1)+"v-"+(h*.12)+"h"+(h*.27)+"l-"+(h*.2)+" -"+(h*.41)+"h"+(h*.11)+"Z",ink,ink,1);
  const wave=(y,c)=>line("M20 "+y+"q10 -9 20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0",c,3);
  const flower=(n,f,m)=>repeat(n,i=>turn(i*360/n,path("M100 99Q68 49 100 45Q132 49 100 99",f,ink,3)))+dot(100,100,17,m)+dot(94,94,4,milk,"none");
  const palm=path("M83 150Q110 103 100 76L108 74Q126 110 103 151Z",brown)+
    path("M105 79Q65 80 54 102Q51 71 85 69Q65 58 56 63Q75 42 100 61Q102 42 124 40Q117 46 114 61Q139 43 157 67Q140 62 124 74Q151 74 145 105Q130 84 105 79Z",leaf)+dot(109,80,7,brown)+dot(99,77,6,brown);
  const boat=path("M95 45L95 116H51Q77 95 95 45Z",milk)+path("M105 54V116H147Z",red)+
    path("M46 122H155L136 139H60Z",gold)+line("M101 48V121")+path("M101 47H128L101 59Z",red,ink,2);
  const moon=path("M82 45Q48 51 59 80Q70 102 94 80Q60 86 82 45",milk,ink,2);
  const backdrop={
    coast:["#63cadd","#13515b",dot(130,83,31,gold,"none")+path("M10 106H190V185H10Z","#24899d","none")+wave(123,"#8ee6d9")+wave(144,milk)],
    peaks:["#75cedf","#283c66",dot(72,75,30,"#ffd579","none")+path("M0 156L74 59L101 97L128 52L190 136V180H0Z","#5384a0",ink,2)+path("M53 87L74 59L93 86L75 79L68 88L65 81ZM106 89L128 52L152 85L132 75L121 87L118 80",milk,"none")+pine(44,136,46)+pine(150,144,41)],
    sunset:["#fb9669","#75373b",dot(100,96,53,"#ffda79","none")+path("M6 95H194V174H6Z","#f39550","none")+path("M17 127L49 111L67 117L134 95L181 107V167H17Z","#bd5042","none")],
    forest:["#94d9cd","#135444",dot(118,76,37,"#ffe189","none")+path("M15 118Q72 73 119 116L176 91V170H20Z","#439569","none")+pine(55,138,61)+pine(150,138,70)+pine(36,139,41)+pine(164,138,50)],
    twilight:["#334e87","#282f55",moon+star(128,60,6,milk,"none")+star(104,44,4,milk,"none")+star(153,86,4,milk,"none")+path("M18 120L63 100L120 121L184 91V180H18Z",violet,"none")],
    field:["#75cbdc","#1a4945",dot(130,70,32,"#ffe690","none")+path("M5 98Q85 86 187 114V188H12Z","#edb14d","none")+path("M0 145Q64 102 199 104V179H0Z","#a7c966","none")+line("M40 133Q92 111 174 111M93 130L155 116","#f9dc73",4)]
  };
  // The collection is alphabetized by state name. The fourth field is the enamel inlay.
  const dies={
    AL:["Alabama","Rocket to the green","twilight",turn(30,path("M82 110L61 136L65 102L84 84M118 110L139 136L135 102L116 84",red)+path("M100 40Q74 66 84 118H116Q126 66 100 40Z",milk)+path("M86 64Q89 51 100 40Q111 51 114 64Z",red)+dot(100,82,10,ice)+path("M90 119Q88 139 100 155Q112 139 110 119Z",gold))],
    AK:["Alaska","Northern lights, long drives","twilight",path("M35 83L66 44L87 73L124 28L153 65L183 44L142 93L121 65L85 104L62 72Z","#43e4b0","none")+path("M28 149L75 92L87 105L110 72L175 146Z","#699abe")+path("M76 119L110 72L145 111L120 101L111 112L102 100Z",milk)+star(144,76,8,gold,"none")],
    AZ:["Arizona","Cactus caddie","sunset",path("M88 150V113Q58 115 57 91V79A9 9 0 0 1 75 79V90Q75 96 88 95V58A12 12 0 0 1 112 58V107Q129 108 129 96V78A9 9 0 0 1 147 78V96Q147 127 112 126V150Z","#3e9f69")+line("M99 63V143M67 85V92M138 83V95","#9de07c",4)+path("M88 49L79 39L91 40L96 31L100 47Z",red,ink,2)],
    AR:["Arkansas","Diamond in the rough","forest",path("M43 84L69 58H131L157 84L100 141Z",ice)+path("M43 84H157L100 141Z",blue)+path("M78 84L100 58L122 84L100 141Z",milk)+line("M69 58L78 84H122L131 58")+star(142,54,13,milk,ink,2)],
    CA:["California","Golden Gate carry","coast",path("M59 126V59H76V126M125 126V59H142V126",red)+line("M35 87L67 56Q100 122 134 56L166 87",ink,6)+line("M35 87L67 56Q100 122 134 56L166 87",red,3)+line("M87 83V112M100 91V112M113 83V112M47 77V112M153 77V112",ink,2)+path("M27 109H173V119H27Z",red)+line("M67 68V103M134 68V103",milk,3)],
    CO:["Colorado","Mile-high flight","peaks",path("M143 91A45 45 0 1 0 143 121H112V91Z",red)+dot(100,106,23,gold)+line("M87 104Q90 95 100 94",milk,4)],
    CT:["Connecticut","Charter Oak club","field",path("M85 144L93 102L68 79L103 96L130 74L109 108L117 144Z",brown)+path("M60 104Q31 94 57 74Q55 54 78 59Q91 34 115 53Q145 43 144 74Q167 82 152 100Q133 114 117 99Q93 110 82 99Z",leaf)+line("M60 82Q64 70 75 73M83 67Q94 52 109 65","#c6e779",5)],
    DE:["Delaware","First off the tee","coast",path("M97 45L151 98L97 151L43 98Z",gold)+path("M90 114H78V130H123V114H111V67H94L76 83L86 95L94 88V114Z",milk)+star(52,72,8,red)+star(143,72,8,red)],
    FL:["Florida","Fairway flamingo","coast",line("M92 116V149M103 116L121 135H101",ink,5)+path("M45 92Q72 88 88 96Q110 84 120 96Q128 89 117 77C91 39 148 33 143 66L132 71Q124 61 122 70C159 109 115 132 85 121Q63 117 45 92Z","#ff8395")+path("M140 61Q159 65 150 83L132 70Z",milk)+path("M150 83L140 75L153 73Z",ink)+dot(132,56,3,ink,"none")+path("M61 101Q93 94 106 110Q83 123 61 101",red,ink,2)],
    GA:["Georgia","Sweet spot","field",path("M96 79Q76 44 53 57Q70 78 96 79M98 72Q115 31 150 53Q135 76 98 72",leaf)+path("M100 73C42 49 37 125 99 148C164 129 159 50 100 73Z","#ff9651")+line("M102 74Q124 100 99 142","#c94f35",4)+line("M65 99Q64 84 80 83",milk,6)],
    HI:["Hawaii","Aloha on the green","coast",flower(5,red,gold)+line("M100 100L133 69",gold,6)+dot(134,68,6,gold,ink,2)+dot(141,76,4,gold,ink,1)],
    ID:["Idaho","Baked in the bunker","peaks",turn(-22,path("M48 107C52 69 83 76 104 69Q151 57 151 106Q146 142 82 135Q44 137 48 107Z","#d9914e")+path("M54 95Q63 77 103 73Q133 63 145 85Q120 107 54 95Z",milk)+path("M87 77H115V93H87Z",gold)+dot(75,114,3,brown,"none")+dot(115,120,4,brown,"none")+dot(128,105,3,brown,"none"))],
    IL:["Illinois","Windy City wedge","twilight",path("M36 144V91H56V65H78V143M78 140V68H87V52H112V68H122V141M122 146V94H135V73H150V105H168V146Z","#39799d")+line("M91 52V34M107 52V34")+line("M92 74V126M105 74V126M65 76V104M142 88V121",gold,4)+line("M40 115Q60 104 86 115T152 108",milk,5)],
    IN:["Indiana","Race to the pin","field",turn(12,line("M67 54V148",ink,7)+path("M67 51H147V111H67Z",milk)+repeat(3,j=>repeat(2,i=>path("M"+(67+40*i+20*(j%2))+" "+(51+j*20)+"h20v20h-20Z",ink,"none")))+dot(67,48,6,gold))],
    IA:["Iowa","Corn-fed carry","field",turn(15,path("M100 44C64 44 66 137 100 148C134 137 136 44 100 44Z",gold)+line("M92 53V124M107 53V122M77 70H123M75 86H125M76 102H121","#d88625")+path("M101 148Q50 124 53 80Q87 96 101 148Q108 106 149 85Q136 141 101 148Z",leaf))],
    KS:["Kansas","Sunflower swing","field",flower(12,gold,brown)+repeat(6,i=>turn(i*60,dot(100,91,2.7,milk,"none")))],
    KY:["Kentucky","Derby day","field",path("M110 146Q111 116 97 108L70 125Q47 129 50 106L78 71L75 47L96 62L111 45L115 64Q155 73 151 140Z",brown)+path("M112 67Q158 65 154 116L141 105L142 126Q133 88 112 67Z",ink)+path("M53 102L67 108L70 123Q43 134 53 102Z",milk)+dot(88,84,4,ink,"none")+line("M100 65L110 105L67 117",gold,5)],
    LA:["Louisiana","Bayou birdie","twilight",path("M94 146L82 129L94 115Q79 79 64 109C28 89 80 51 91 98Q73 74 100 41Q127 74 109 98C120 51 172 89 136 109Q121 79 106 115L118 129L106 146L100 152Z",gold)+path("M76 108H124V120H76Z",milk)],
    ME:["Maine","Lobster roll","coast",path("M89 97Q60 100 58 83Q32 73 58 46L62 68L77 49Q94 69 74 83L92 89M111 97Q140 100 142 83Q168 73 142 46L138 68L123 49Q106 69 126 83L108 89",red)+path("M92 133Q64 74 100 73Q136 74 108 133L123 147H77Z",red)+line("M84 101H116M85 113H115M90 124H110M86 109L68 108L58 123M114 109L132 108L142 123")+dot(94,85,3,ink,"none")+dot(106,85,3,ink,"none")],
    MD:["Maryland","Claw your way back","coast",path("M74 96L57 74Q34 61 64 48L63 64L80 53Q85 79 73 76L90 93M126 96L143 74Q166 61 136 48L137 64L120 53Q115 79 127 76L110 93",red)+line("M80 107L58 103L44 118M77 117L58 126L56 141M120 107L142 103L156 118M123 117L142 126L144 141",ink,6)+path("M58 106Q100 63 142 106Q124 146 76 128Z",red)+dot(87,93,9,milk)+dot(113,93,9,milk)+dot(90,94,4,ink,"none")+dot(110,94,4,ink,"none")+line("M89 112Q100 125 111 112")],
    MA:["Massachusetts","Cape Cod carry","coast",path("M67 149L79 80H111L125 149Z",milk)+path("M75 105H116L120 121H72Z",red)+path("M73 81V61H117V81Z",gold)+path("M64 61L95 39L126 61ZM86 148V130H105V148Z",red)+line("M69 82H121M95 61V81")+path("M120 65L169 49V82L120 76Z","#ffecac","none")],
    MI:["Michigan","The mitten","coast",turn(9,path("M73 137L72 88Q70 52 84 62Q88 43 99 54Q111 42 117 58Q136 46 134 87L132 112Q133 144 99 145L82 143L52 105Q47 90 59 90L74 102Z",blue)+path("M76 129H127V148H76Z",red)+star(101,91,25,milk,milk,1))],
    MN:["Minnesota","Loon for a loop","coast",path("M39 125Q56 87 108 103L112 77C108 45 145 47 144 75L164 84L139 87Q130 92 135 115Q119 143 39 125Z",ink)+path("M46 119Q80 130 125 110Q131 130 105 131L60 128Z",milk,"none")+line("M113 90L134 94M113 96L132 100",milk,3)+dot(132,69,4,red,"none")+repeat(5,i=>dot(65+i*9,112-i%2*5,2.6,milk,"none"))],
    MS:["Mississippi","Magnolia magic","forest",path("M93 115Q34 121 43 69Q85 71 93 115M103 115Q163 119 158 66Q109 78 103 115",leaf)+flower(7,milk,gold)+line("M93 97L98 106L103 95L108 103",brown,2)],
    MO:["Missouri","Gateway to the green","sunset",path("M37 147C56 7 144 7 163 147L141 147C126 35 74 35 59 147Z",milk)+line("M47 140Q66 52 101 49",gold,3)+path("M79 148V117H94V97H108V130H117V111H125V148Z",ink)],
    MT:["Montana","Big sky, big drive","peaks",path("M37 79L66 74L77 65L97 78L116 66L127 79L162 76L144 98L116 102L101 128L86 101L56 100Z",brown)+path("M79 81Q96 57 117 77L134 90L110 91L95 105L90 92Z",milk)+path("M110 80L134 90H111Z",gold)+dot(104,78,3,ink,"none")],
    NE:["Nebraska","Prairie wind","field",path("M78 150L96 83H105L124 150Z",milk)+line("M87 121L118 144M112 120L84 144")+repeat(8,i=>turn(i*45,path("M100 87L87 47L107 43L104 87Z",red,ink,2),100,87))+dot(100,87,10,gold)],
    NV:["Nevada","Lucky bounce","twilight",turn(-14,path("M57 56H143V142H57Z",red)+path("M65 64H135V134H65Z",milk)+[0,1,2,3,4].map((i)=>dot([79,121,100,79,121][i],[78,78,99,121,121][i],7,red,ink,2)).join(""))],
    NH:["New Hampshire","Granite climb","forest",path("M45 136L65 103L73 69L115 45L136 68L126 81L137 95L124 98L129 104L120 109L122 120L104 125L97 148Z","#88aaba")+path("M73 69L115 45L94 76L104 102L77 123L56 129Z",milk)+line("M109 77L126 81M94 76L84 104")],
    NJ:["New Jersey","Down the shore","coast",dot(100,91,43,"none",ink,7)+dot(100,91,43,"none",milk,3)+line("M73 148L100 91L128 148M100 48V135M57 91H143M70 61L130 121M70 121L130 61")+repeat(8,i=>turn(i*45,dot(100,48,7,i%2?gold:red,ink,2),100,91))+dot(100,91,10,gold)],
    NM:["New Mexico","Up, up and away","sunset",path("M86 119C51 79 49 43 100 40C151 43 149 79 114 119Z",red)+path("M93 117C77 80 74 46 100 40C126 46 123 80 107 117Z",gold)+line("M100 41V118M86 119L94 135H106L114 119")+path("M87 130H113L110 145H90Z",milk)+path("M62 81H138L131 97H69Z","#3da69c")],
    NY:["New York","Big Apple approach","twilight",path("M87 72Q79 54 99 38Q98 55 109 55Q124 69 107 80Z",gold)+path("M49 145L68 120L68 96L47 88L75 86L56 62L84 77L84 46L100 76L119 46L117 76L146 62L127 86L155 88L132 97L131 120L150 145Z","#6fc2ac")+path("M73 98Q100 78 127 98L122 127L104 143L85 135Z","#9ee0c3")+line("M80 108L93 111M108 110L119 108M101 110L98 121H105M95 129H107")],
    NC:["North Carolina","First in flight","coast",turn(-12,path("M41 76H160L150 87H50ZM48 103H153L144 114H57Z",milk)+line("M63 86V104M82 86V104M118 86V104M137 86V104M100 62V130",ink,4)+path("M85 116H114L123 127H77Z",red)+dot(100,97,10,gold))],
    ND:["North Dakota","Badlands bison","sunset",path("M71 63Q100 42 129 63L140 88L124 127L109 144H91L76 127L60 88Z",brown)+path("M78 76Q48 80 46 55Q35 102 74 100M122 76Q152 80 154 55Q165 102 126 100",milk)+path("M71 80Q100 61 129 80L119 116H81Z",ink)+dot(84,90,4,gold,"none")+dot(116,90,4,gold,"none")+path("M79 128Q100 94 121 128L112 138H88Z","#da8b55")+line("M91 121L94 125M109 121L106 125")],
    OH:["Ohio","Buckeye bounce","forest",repeat(5,i=>turn(i*47-94,path("M100 105Q68 68 100 43Q132 68 100 105Z",leaf),100,105))+dot(100,115,29,brown)+dot(108,120,16,"#efb874",ink,2)+line("M81 110L87 101",milk,5)],
    OK:["Oklahoma","Tailwind on the plains","field",path("M46 75Q29 52 64 51Q73 31 100 46Q134 31 140 59Q173 59 152 83L118 109Q83 122 103 154L83 137Q72 118 89 101Z",milk)+line("M46 75Q82 90 147 79M67 88Q92 99 134 90M83 101L117 104M83 117L106 115","#44717d",5)],
    OR:["Oregon","Beyond the pines","peaks",pine(77,148,87)+pine(125,146,72)+pine(101,152,111)+line("M101 58V143M101 81L89 90M101 102L117 112M101 116L84 129","#a7d467",4)],
    PA:["Pennsylvania","Let the irons ring","twilight",path("M56 59H144V77H56Z",brown)+dot(100,60,10,gold)+dot(100,133,11,ink)+path("M50 127C79 103 57 76 99 72C141 76 120 103 150 127L149 135H51Z",gold)+line("M68 117H132M103 78L95 94L103 101L92 113L97 134")+line("M80 107L86 89",milk,6)],
    RI:["Rhode Island","Ocean State open","coast",boat],
    SC:["South Carolina","Palmetto putt","twilight",palm],
    SD:["South Dakota","Black Hills gold","peaks",path("M29 147L50 86L64 64L81 72L104 54L120 80L136 72L163 128L154 150Z","#c5916a")+repeat(4,i=>'<g transform="translate('+(58+i*24)+' '+[90,83,75,91][i]+')">'+path("M-13 1L-10 -10L7 -9L11 6L15 15L9 18L7 31L-4 34L-11 21Z","#e7c497",ink,2)+line("M0 8L7 9M2 23L8 23M-7 -1L-6 11",brown,2)+'</g>')],
    TN:["Tennessee","Music City swing","sunset",turn(31,path("M94 86V46H106V87Q132 85 122 108C154 147 61 162 70 117Q82 108 75 97Q74 82 94 86Z",brown)+path("M91 47V30H109V47Z",gold)+dot(100,110,13,ink,gold,3)+line("M98 49V130M103 49V130",milk,2)+line("M87 131H113",ink,5))+line("M56 85V63L73 60V78")+dot(50,85,6,ink)+dot(68,78,6,ink)],
    TX:["Texas","Lone Star longhorn","sunset",path("M79 99Q23 100 32 49Q43 80 85 72M121 99Q177 100 168 49Q157 80 115 72",milk)+path("M62 78L100 66L138 78L120 104L113 137Q100 153 87 137L80 104Z","#b75d30")+path("M81 125Q100 113 119 125L114 140H86Z",milk)+line("M91 130L94 134M109 130L106 134",ink,4)+star(100,89,24,gold)],
    UT:["Utah","Through the arch","sunset",path("M41 146L58 108L64 66L94 50L126 56L148 85L141 121L153 150L112 146Q134 93 103 83Q80 84 85 142Z","#cf5431")+line("M55 134L70 106L73 75L99 61L121 66L134 83","#ffac63",6)+line("M116 135L132 117L134 95","#8d392e",4)],
    VT:["Vermont","Maple magic","forest",path("M98 146V121L69 129L75 115L44 93L61 90L58 69L80 80L74 55L90 62L100 38L110 62L126 55L120 80L142 69L139 90L156 93L125 115L131 129L102 121V146Z",red)+line("M100 73V119M72 92L100 110L128 92",gold,4)],
    VA:["Virginia","Dogwood drive","forest",turn(45,flower(4,milk,gold))+repeat(4,i=>turn(i*90,dot(69,69,5,pink,brown,2)))],
    WA:["Washington","Needle in the sky","peaks",path("M79 151Q97 112 86 76H114Q103 112 121 151H108L100 110L92 151Z",milk)+line("M100 37V61",ink,4)+path("M56 68L83 59H117L144 68L116 81H84Z",red)+line("M69 70H131",milk,5)+path("M84 124H116V133H84Z",milk)],
    WV:["West Virginia","Mountain drive","forest",path("M12 90H188V102H12Z",gold)+path("M31 144Q98 42 169 144L152 146Q99 70 48 146Z",red)+line("M47 99V124M61 99V111M139 99V111M153 99V124M88 100V96M112 100V96",ink,4)+line("M27 86H177",milk,3)],
    WI:["Wisconsin","A wedge of cheddar","field",path("M47 92Q75 39 123 66L157 105V137L47 128Z","#f1992d")+path("M47 92Q75 39 123 66L157 105Z","#ffe064")+dot(91,75,7,"#ec9826",brown,2)+dot(125,88,6,"#ec9826",brown,2)+dot(66,111,6,brown)+dot(111,117,9,brown)+dot(141,123,4,brown)],
    WY:["Wyoming","Wild West wedge","peaks",turn(-10,path("M65 107L76 59Q82 49 100 60Q118 49 124 59L135 107Z",brown)+path("M67 91Q100 105 133 91L140 113H60Z",red)+path("M38 96Q95 129 162 96Q156 146 100 136Q41 146 38 96Z","#e9a45b")+star(100,100,18,gold))]
  };
  const names = Object.fromEntries(Object.entries(dies).map(([code,row])=>[code,row[0]]));
  const urls = new Map();
  function image(code) {
    if (urls.has(code)) return urls.get(code);
    const [name, title, theme, art] = dies[code];
    const number = String(Object.keys(dies).indexOf(code)+1).padStart(2,"0");
    const [sky,band,land] = backdrop[theme];
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 200 200" stroke-linejoin="round" stroke-linecap="round">'+
      '<title>'+name+' · '+title+'</title><desc>Junior Golf Passport original state stamp '+number+' of 50</desc><defs>'+
      '<linearGradient id="rim" x1="0" y1="0" x2=".8" y2="1"><stop stop-color="#a75626"/><stop offset=".22" stop-color="#fff6b0"/><stop offset=".47" stop-color="#d6802a"/><stop offset=".75" stop-color="#ffe290"/><stop offset="1" stop-color="#b55d28"/></linearGradient>'+
      '<clipPath id="inlay"><circle cx="100" cy="100" r="69"/></clipPath>'+
      '<path id="arc" d="M21 100A79 79 0 0 1 179 100"/>'+
      '<path id="series" d="M13 100A87 87 0 0 0 187 100"/></defs>'+
      dot(100,100,98,"url(#rim)","#6a3f20",2)+dot(100,100,94,band,"#fff1a9",1.6)+
      '<circle cx="100" cy="100" r="96" fill="none" stroke="#9c5c2d" stroke-width="3" stroke-dasharray="1 4"/>'+
      '<g clip-path="url(#inlay)">'+dot(100,100,70,sky,"none")+land+art+
      path("M13 166Q102 119 192 164V200H10Z","#6ab04f",ink,3)+
      path("M32 154Q120 138 157 176L56 178Z","#b4d867","none")+
      line("M139 111V152",ink,5)+line("M139 111V152",milk,2)+path("M140 109L164 117L140 126Z",red,ink,2.8)+
      dot(62,148,6,milk,ink,2)+'</g>'+
      dot(100,100,70,"none","url(#rim)",4)+star(24,122,6,gold,"none")+star(176,122,6,gold,"none")+
      '<g fill="#fff5cf" font-family="Arial, sans-serif" font-weight="900" text-anchor="middle">'+
      '<text font-size="'+(name.length>12?14:16)+'" letter-spacing="1.6"><textPath xlink:href="#arc" startOffset="50%">'+name.toUpperCase()+'</textPath></text>'+
      '<text font-size="11" letter-spacing="1.1"><textPath xlink:href="#series" startOffset="26%">JGP</textPath></text>'+
      '<text font-size="10" letter-spacing=".6"><textPath xlink:href="#series" startOffset="74%">'+number+'/50</textPath></text>'+
      path("M72 164Q100 155 128 164L125 186Q100 195 75 186Z",ink,"url(#rim)",3)+
      '<text x="101" y="182" font-size="21" letter-spacing="2">'+code+'</text></g></svg>';
    const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    urls.set(code,url);
    return url;
  }
  window.StateArt = {names, image, caption:code=>dies[code][1]};
})();
