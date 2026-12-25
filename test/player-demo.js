// Geometry-only engine exercise, not a canned course or a fallback for AI generation.
const p=(x,y)=>({x,y});
const shape=(id,label,x,y,shape='card',tone='violet',size='medium',points)=>({id,label,anchor:p(x,y),shape,tone,size,...(points?{points}:{})});
const feedback=(success,retry,hint)=>({success,retry,hints:[hint],commonMistakes:[]});
const step=(id,phase,strategy,instruction,objects,interaction,fx,relations=[],animations=[])=>({id,phase,strategy,
  rationale:'Use the scene to try the player controls.',concepts:['control'],instruction,expectedAction:instruction,outcome:fx.success,scene:{objects,relations,animations},interaction,feedback:fx});
export const demoPlan={schemaVersion:'1.0.0',sceneVersion:'pagepal.scene.v2',topic:'The Shape Studio',language:'en',sourceLanguage:null,subject:null,
  evidence:[{id:'sample',kind:'text',page:1,location:'Engine test instructions'}],mathReview:[],
  lesson:{title:'The Shape Studio',learner:{level:'beginner',adaptation:'Try one control at a time.',pace:'self_paced'},
    objectives:[{id:'goal',text:'Use basic player controls to change a scene.',concepts:['control']}],
    concepts:[{id:'control',role:'fundamental',name:'Scene controls',explanation:'Player controls change the scene.',claim:'source',citations:[{id:'sample',quote:'Player controls change the scene.'}]}],
    relationships:[],vocabulary:[],applications:[],alternatives:[{concept:'control',trigger:'needs_slower_pace',strategy:'demonstration',explanation:'Replay an animation or use the large control buttons.'}],
    steps:[
      step('dock','introduce','manipulation','Move the purple triangle into its dock.',[
        shape('triangle','Purple triangle',.23,.51,'polygon','violet','large',[p(.11,.51),p(.23,.30),p(.35,.51)]),
        shape('dock','Triangle dock',.76,.51,'rectangle','teal','large'),
      ],{kind:'move',object:'triangle',target:'dock'},feedback('You found the triangle’s dock!','Try dropping it inside the dashed dock.','Tap the triangle and then the dock, or drag it there.'),[],[{kind:'highlight',object:'triangle',ms:950}]),
      step('pairs','practice','matching','Match each piece to its colour name.',[
        shape('blue','Blue circle',.22,.30,'circle','blue'),shape('gold','Gold rectangle',.22,.72,'rectangle','amber'),shape('goldname','Gold',.77,.30,'card','neutral'),shape('bluename','Blue',.77,.72,'card','neutral'),
      ],{kind:'match',pairs:[{object:'blue',target:'bluename'},{object:'gold',target:'goldname'}]},feedback('Both pairs match!','That pair does not match. Try the other name.','Read the name on each piece as well as its colour.')),
      step('order','practice','sequencing','Put the pieces in order: small, medium, large.',[
        shape('big','Large',.80,.57,'circle','blue','large'),shape('small','Small',.20,.57,'circle','teal','small'),shape('medium','Medium',.49,.57,'circle','amber','medium'),
      ],{kind:'sequence',order:['small','medium','big']},feedback('The pieces are in size order.','Check the order again.','Start with the smallest piece.')),
      step('rotate','practice','spatial_exploration','Rotate the arrow right twice and make it larger twice.',[shape('arrow','Arrow',.49,.49,'arrow','violet','large'),shape('checkmark','Change the arrow',.77,.76,'label','neutral','medium')],{kind:'choose',options:['arrow','checkmark'],answer:'arrow'},feedback('The arrow is in its new pose.','Check how far the arrow turned and grew.','Rotate right twice, and make larger twice.')),
      step('join','practice','manipulation','Bring the two pieces together.',[
        shape('part_a','Part A',.27,.49,'rectangle','amber','large'),shape('part_b','Part B',.72,.49,'circle','violet','large'),
      ],{kind:'move',object:'part_a',target:'part_b'},feedback('The two pieces are together.','The pieces still need to come together.','Try the Bring together button.'),[{from:'part_a',to:'part_b',kind:'connects'}]),
      step('switch','practice','visual_experiment','Try both settings and watch the pointer.',[
        shape('pointer','Pointer',.22,.46,'arrow','violet','medium'),shape('left','Left',.24,.76,'label','neutral','small'),shape('right','Right',.76,.76,'label','neutral','small'),
      ],{kind:'choose',options:['left','right'],answer:'right'},feedback('You tried both settings and saw the pointer move.','Try both settings first.','Switch between the left and right settings.')),
      step('challenge','assess','interactive_diagram','Find the object with a dashed connection to the square.',[
        shape('square','Square',.22,.51,'rectangle','teal','small'),shape('circle','Circle',.72,.31,'circle','violet','medium'),shape('other','Label',.72,.73,'card','amber'),
      ],{kind:'choose',options:['circle','other'],answer:'circle'},feedback('You followed the dashed line.','Try following the dashed line from the square.','The dashed line goes up and to the right.'),[{from:'square',to:'circle',kind:'aligned_with'}]),
    ],checks:[{step:'pairs',objectives:['goal'],criterion:'Pair the pieces with their names.'}],finalAssessment:[{step:'challenge',objectives:['goal'],criterion:'Follow the visible connection.'}],math:[],confidence:'high',uncertainty:[]},
  enhancements:[
    {step:'rotate',placements:[{object:'arrow',layer:'front'},{object:'checkmark',layer:'back'}],groups:[],animations:[{kind:'rotate_to',object:'arrow',degrees:30,ms:650},{kind:'scale_to',object:'arrow',percent:120,ms:550},{kind:'fade_out',object:'checkmark',ms:360}],activity:{kind:'transform',object:'arrow',goalDegrees:30,goalPercent:120}},
    {step:'join',placements:[],groups:[{id:'parts',objects:['part_a','part_b'],combinedAt:p(.5,.5)}],animations:[],activity:{kind:'assemble',group:'parts',goal:'combine'}},
    {step:'switch',placements:[],groups:[],animations:[],activity:{kind:'experiment',control:'Pointer setting',states:[
      {id:'left',label:'Left setting',observation:'The pointer is above Left.',effects:[{object:'pointer',anchor:p(.24,.46)}],evidence:{id:'sample',quote:'The left setting maps the pointer to the left.'}},
      {id:'right',label:'Right setting',observation:'The pointer is above Right.',effects:[{object:'pointer',anchor:p(.76,.46)}],evidence:{id:'sample',quote:'The right setting maps the pointer to the right.'}},
    ]}},
  ],
};
