// Run with: node --test tests/tracker-sync.test.cjs
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const names=['clone','stamp','editStamp','normalizeAttendanceRecord','preferFirst','mergeRecord','mergeStudent','attendanceDays'];
// These helpers contain no template literals or brace characters in strings.
function declaration(name){
 const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);
 let end=source.indexOf('{',start),depth=1;
 while(depth&&++end<source.length){if(source[end]==='{')depth++;if(source[end]==='}')depth--}
 assert.equal(depth,0,name);return source.slice(start,end+1);
}
const context=vm.createContext({});
vm.runInContext('const FOLLOWUP_FIELDS=["notes","homework","participation","behavior","grade"];\n'+names.map(declaration).join('\n')+'\nglobalThis.api={'+names.join(',')+'}',context);
const {mergeRecord,mergeStudent,normalizeAttendanceRecord,attendanceDays}=context.api;
const plain=x=>JSON.parse(JSON.stringify(x));
test('independent attendance edits from two devices survive a merge',()=>{
 const a={u:200,days:{4:'غ',5:'✓'},dayU:{4:200,5:100}};
 const b={u:300,days:{4:'✓',5:'ت'},dayU:{4:100,5:300}};
 const result=mergeRecord(a,b);assert.equal(result.days[4],'غ');assert.equal(result.days[5],'ت');
 assert.deepEqual(plain(result),plain(mergeRecord(b,a)));
});
test('clearing a day survives newer edits to other days',()=>{
 const cleared={u:200,days:{4:''},dayU:{4:200}};
 const other={u:300,days:{4:'✓',5:'غ'},dayU:{4:100,5:300}};
 const result=mergeRecord(cleared,other);assert.equal(result.days[4],'');assert.equal(result.days[5],'غ');
});
test('monthly notes and attendance keep independent modification times',()=>{
 const a={u:200,days:{4:'غ'},dayU:{4:200},notes:'old',fieldU:{notes:100}};
 const b={u:300,days:{4:'✓'},dayU:{4:100},notes:'new',fieldU:{notes:300}};
 const result=mergeRecord(a,b);assert.equal(result.days[4],'غ');assert.equal(result.notes,'new');
});
test('clearing followup text does not resurrect stale text',()=>{
 const a={u:200,notes:'',fieldU:{notes:200}};
 const b={u:300,days:{5:'✓'},dayU:{5:300},notes:'old',fieldU:{notes:100}};
 assert.equal(mergeRecord(a,b).notes,'');
});
test('legacy records retain disjoint days and normalize without mutating inputs',()=>{
 const old={u:100,days:{4:'✓'},notes:'legacy'},before=JSON.stringify(old);
 const result=mergeRecord(old,{u:200,days:{5:'غ'}});
 assert.deepEqual(plain(result.days),{'4':'✓','5':'غ'});assert.equal(result.notes,'legacy');
 assert.equal(JSON.stringify(old),before);
 assert.equal(normalizeAttendanceRecord(old).dayU[4],100);
});
test('equal timestamps converge regardless of merge direction and repeated merges',()=>{
 const a={u:100,days:{4:'غ'},notes:'alpha'},b={u:100,days:{4:'✓'},notes:'beta'};
 const merged=mergeRecord(a,b);assert.deepEqual(plain(merged),plain(mergeRecord(b,a)));
 assert.deepEqual(plain(merged),plain(mergeRecord(merged,a)));
});
test('archive state survives a newer name edit and a later restore wins',()=>{
 const archived={id:'s',name:'old',archived:true,archiveU:200,u:200};
 const edited={id:'s',name:'new',archived:false,archiveU:0,u:300};
 const result=mergeStudent(archived,edited);assert.equal(result.name,'new');assert.equal(result.archived,true);
 const restored={...edited,archiveU:400,u:400};assert.equal(mergeStudent(archived,restored).archived,false);
});
test('all month lengths exclude Friday and Saturday without renumbering dates',()=>{
 for(const [year,month,count] of [[2026,0,21],[2026,1,20],[2028,1,21],[2026,8,22]]){
   const days=plain(attendanceDays(year,month));assert.equal(days.length,count);
   assert.ok(days.every(d=>new Date(year,month,d).getDay()<5));
 }
 assert.deepEqual(plain(attendanceDays(2026,0)).slice(0,4),[1,4,5,6]);
});
