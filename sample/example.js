// Fictional scrapbook. No live passport, geocoding, or signed media required.
(function () {
  const pine = {id:"pine",name:"Pine Hollow",city:"Tyler",state:"Texas",latitude:32.35,longitude:-95.3};
  const dunes = {id:"dunes",name:"Sunset Dunes",city:"Biloxi",state:"Mississippi",latitude:30.4,longitude:-88.9};
  const palms = {id:"palms",name:"Palm Grove",city:"Ocala",state:"Florida",latitude:29.2,longitude:-82.13};
  const visit = (id,course,played_on,title,story,tags) => ({id,course,played_on,title,story,tags,entry_type:"memory"});
  const lesson = visit("lesson",null,"2026-06-08","Hold the finish",
    "I tried to stay balanced until the ball landed. My last three shots stayed together. Next time I’ll try it on the sixth tee.",["Practice lesson"]);
  window.JGP_SAMPLE = {
    golfer:{slug:"sample",display_name:"Eli",headline:"Three courses, a lucky ball and a summer with Grandpa.",passport_mode:"private"},
    posts:[
      {...visit("creek",pine,"2026-06-14","Nine holes with Grandpa",
        "I finally got over the creek on the sixth. Grandpa gave me his lucky ball, but I think it was the way I finished my swing.",["memorable drive"]),lesson:"lesson",round:{holes:9}},
      {...lesson,roundLink:"creek"},
      visit("birdie",palms,"2026-05-03","My first birdie",
        "The putt went all the way around the cup before it dropped. Dad cheered so loudly a duck flew off the pond.",["first birdie"]),
      visit("sand",dunes,"2026-04-19","A day at the beach",
        "I had sand in both shoes by the third hole. By the ninth I could get out of the bunker in one shot.",["sand crab","new state"]),
      visit("turtle",pine,"2026-04-06","First time on the big course",
        "We spotted a turtle by the creek. I hit my ball in the water, and Grandpa said the turtle got a souvenir.",["splash club"])
    ],
    photos:["junior-golf-hero.jpg","range.svg","green.svg","beach.svg","creek.svg"].map((file,i)=>({
      id:"sample-"+i,post_id:["creek","lesson","birdie","sand","turtle"][i],linked_type:"memory",
      signed_url:i?"/sample/"+file:"/assets/"+file,caption:i?"Illustration of a favorite golf memory":"At the tee with Grandpa",is_cover:true
    })),
    achievements:[{title:"First birdie",achieved_on:"2026-05-03",post_id:"birdie"}],
    goals:[{title:"Play nine holes with one ball",description:"Next stop, Pine Hollow.",status:"active"}]
  };
})();
