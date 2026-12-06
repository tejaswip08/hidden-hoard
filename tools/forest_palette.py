"""Art-directed visual assignments only. Never moves a tree or changes gameplay layout."""
import json,math,os,collections
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
L=json.load(open(ROOT+'/src/shared/layout.json'))
zones=[{'name':'Blossom grove','p':[-18,-5],'r':[14,17],'v':5,'colors':['#CB548C','#E47CA0','#B7437E']},
       {'name':'Amber woodland','p':[6,-21],'r':[15,13],'v':6,'colors':['#CF7939','#D69743','#BE6240']},
       {'name':'Golden cottage grove','p':[37,-10],'r':[13,16],'v':7,'colors':['#C5B142','#D6BC53','#B49B36']},
       {'name':'Coral river bend','p':[13,18],'r':[10,9],'v':6,'colors':['#C7544D','#D97059','#B94651']},
       {'name':'Jade creek','p':[-28,22],'r':[8,10],'v':8,'colors':['#418D87','#3A7A7B','#519C91']}]
def zone(x,z):
    choices=[(math.hypot((x-a['p'][0])/a['r'][0],(z-a['p'][1])/a['r'][1]),a) for a in zones]
    d,a=min(choices,key=lambda x:x[0]);return a if d<1 else None
out={'zones':zones,'trees':[],'bushes':[]}
for i,t in enumerate(L['trees']):
    x,z=t['p'];a=zone(x,z);edge=max(abs(x)/52,abs(z)/44);pick=(i*7+int(abs(x*3+z)))%3
    if t['kind']=='round' and a and edge<1:
        out['trees'].append({'v':a['v'],'c':a['colors'][pick],'grove':a['name']})
    else:
        palette=['#396F43','#2D6242','#497D49'] if edge>.75 else ['#83AB43','#94B94F','#709E40']
        out['trees'].append({'v':t['v'],'c':palette[pick],'grove':'Emerald frame' if edge>.75 else 'Lime clearing'})
for i,b in enumerate(L['bushes']):
    a=zone(*b['p']);out['bushes'].append({'c':a['colors'][i%3] if a and i%4==0 else ['#4E7B3C','#658C42','#38734A'][i%3]})
json.dump(out,open(ROOT+'/src/shared/forest_style.json','w'),indent=2)
print(collections.Counter(t['grove'] for t in out['trees']))
