# 05강 2회차(해설 재대조) 새 문제 검산: 방법 1 직접 대입, 방법 2 sympy dsolve
import sympy as sp
x, C = sp.symbols('x C', real=True)
Y = sp.Function('y')
# 169: y' + 2y = 1 (0<=x<=1), 0 (x>1), y(0)=0
y1 = sp.Rational(1, 2)*(1 - sp.exp(-2*x))
assert sp.simplify(y1.diff(x) + 2*y1 - 1) == 0 and y1.subs(x, 0) == 0
y2 = sp.Rational(1, 2)*(sp.exp(2) - 1)*sp.exp(-2*x)
assert sp.simplify(y2.diff(x) + 2*y2) == 0
assert sp.simplify(y2.subs(x, 1) - y1.subs(x, 1)) == 0          # x = 1 에서 연속
for W in [y1, sp.Integer(0), sp.Rational(1, 2)*(1 - sp.exp(-2))*sp.exp(-2*x)]:
    assert sp.simplify(W.subs(x, 1) - y1.subs(x, 1)) != 0 or sp.simplify(W.diff(x) + 2*W) != 0
s1 = sp.dsolve(Y(x).diff(x) + 2*Y(x) - 1, ics={Y(0): 0}).rhs
s2 = sp.dsolve(Y(x).diff(x) + 2*Y(x), ics={Y(1): s1.subs(x, 1)}).rhs
print('169:', s1, '|', sp.simplify(s2)); assert sp.simplify(s2 - y2) == 0
# 166: y' + 1 = e^{x-y}, z = e^y -> z' + z = e^x -> e^y = e^x/2 + C e^{-x}
y = sp.log(sp.exp(x)/2 + C*sp.exp(-x))
assert sp.simplify(y.diff(x) + 1 - sp.exp(x - y)) == 0
for W in [sp.log(sp.exp(x)/2 + C), sp.exp(x)/2 + C*sp.exp(-x), sp.log(sp.exp(x) + C*sp.exp(-x))]:
    assert sp.simplify(W.diff(x) + 1 - sp.exp(x - W)) != 0
z = sp.Function('z'); print('166:', sp.dsolve(z(x).diff(x) + z(x) - sp.exp(x)))
# y' + 2y = 4 (남은 두 문제의 해설용)
print('2y=4:', sp.dsolve(Y(x).diff(x) + 2*Y(x) - 4))
print('verify05c OK')
