# City gate: 1-5 scores per criterion from the evidence bank; weights locked with Vinayak before scoring.
import itertools
W={'density':35,'competition':25,'transit':25,'comfort':15}
S={ # density, competition(5=least), transit, comfort
 'Bengaluru':  (5.0,3.0,(3.0+1.0)/2,(4+4)/2),
 'Hyderabad':  (4.5,3.0,(2.5+3.5)/2,(2+4)/2),
 'Mumbai':     (4.0,2.0,(3.0+2.5)/2,(4+4)/2),
 'Ahmedabad':  (2.5,4.5,(2.5+4.0)/2,(1+4)/2),
 'Delhi NCR':  (5.0,1.0,(5.0+3.0)/2,(2+1)/2),
 'Pune':       (4.0,3.5,(1.5+1.5)/2,(2+3)/2),
 'Kolkata':    (3.0,3.5,(2.5+3.0)/2,(3+1)/2),
 'Chennai':    (3.0,3.0,(2.0+3.0)/2,(3+3)/2),
}
def score(w):
    t=sum(w.values()); return sorted(((sum(v*w[k]/t for v,k in zip(s,W)),c) for c,s in S.items()),reverse=True)
for s,c in score(W): print(f'{c:10s} {s:.2f}')
# sensitivity: move 10 points between any two criteria
wins={}
for a,b in itertools.permutations(W,2):
    w=dict(W); w[a]+=10; w[b]-=10
    top=score(w)[:2]; wins.setdefault(top[0][1],[]).append(f'+{a}/-{b}')
print({k:len(v) for k,v in wins.items()}); print(wins)
