# 07강 2회차(해설 재대조) 새 문제 검산: 방법 1 직접 대입, 방법 2 sympy dsolve / 다른 풀이
import sympy as sp
x, C, a = sp.symbols('x C a')
# 193: y' + 2y^2 - y = 1 의 상수 특수해 y = a  ->  2a^2 - a - 1 = 0
roots = sp.solve(2*a**2 - a - 1, a); print('193 상수해:', roots)
assert set(roots) == {1, sp.Rational(-1, 2)}
def res193(Y): return sp.simplify(Y.diff(x) + 2*Y**2 - Y - 1)
assert res193(sp.Integer(1)) == 0 and res193(sp.Rational(-1, 2)) == 0 and res193(sp.Integer(-1)) != 0
G = (C*sp.exp(3*x) + 1)/(C*sp.exp(3*x) - 2)      # 해설 193번 일반해: 대입 확인
assert res193(G) == 0
# 196: y' = 1 + (x - y)^2, y1 = x  ->  y = x + 1/(C - x)
def res196(Y): return sp.simplify(Y.diff(x) - 1 - (x - Y)**2)
assert res196(x) == 0 and res196(x + 1/(C - x)) == 0
for W in [x - 1/(C - x), x + 1/(C + x), 1/(C - x)]:
    assert res196(W) != 0
z = sp.Function('z'); print('196 z=y-x:', sp.dsolve(z(x).diff(x) - z(x)**2))   # z' = z^2
print('verify07c OK')
