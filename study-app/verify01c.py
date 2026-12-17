# 01강 2회차(해설 재대조) 새 문제 검산: 방법 1 직접 대입, 방법 2 sympy dsolve / 적분
import sympy as sp
x, C = sp.symbols('x C')
y = sp.Function('y')(x); yp = y.diff(x)
def res_explicit(Y, f): return sp.simplify(sp.diff(Y, x) - f(Y))
def res_implicit(F, rhs): return sp.simplify(sp.diff(F, x).subs(yp, rhs))

# 34(2): y' = (y-1)^2 + 0.01  ->  y = tan((x+C)/10)/10 + 1
f = lambda Y: (Y - 1)**2 + sp.Rational(1, 100)
assert res_explicit(sp.tan((x + C)/10)/10 + 1, f) == 0
for W in [10*sp.tan(10*x + C) + 1, sp.tan(x/10)/10 + C, 1 - 1/(x + C)]:
    assert res_explicit(W, f) != 0
assert res_explicit(1 - 1/(x + C), lambda Y: (Y - 1)**2) == 0   # 0.01 을 빼면 나오는 답 (34(1))
print(sp.integrate(1/((sp.Symbol('u'))**2 + sp.Rational(1, 100)), sp.Symbol('u')))  # 10 atan(10u)

# 9: y' = sec^2 y  ->  2y + sin 2y = 4x + C
rhs = 1/sp.cos(y)**2
assert res_implicit(2*y + sp.sin(2*y) - 4*x, rhs) == 0
for W in [sp.tan(y) - x, 2*y - sp.sin(2*y) - 4*x, y + sp.sin(2*y) - 2*x]:
    assert res_implicit(W, rhs) != 0
v = sp.Symbol('v'); assert sp.simplify(sp.integrate(sp.cos(v)**2, v) - (v/2 + sp.sin(2*v)/4)) == 0

# 20: 인수분해와 음함수 해 ((x+4)/(y+3))^5 = C e^(x-y)
X, Yv = sp.symbols('X Yv')
assert sp.factor(X*Yv + 3*X - Yv - 3) == (X - 1)*(Yv + 3)
assert sp.factor(X*Yv - 2*X + 4*Yv - 8) == (X + 4)*(Yv - 2)
rhs = (x - 1)*(y + 3)/((x + 4)*(y - 2))
F = 5*sp.log(x + 4) - 5*sp.log(y + 3) - (x - y)          # ln 형태 (C 흡수 전)
assert res_implicit(F, rhs) == 0
G = (x + 4)**5/((y + 3)**5*sp.exp(x - y))                # = C 꼴
assert sp.simplify(sp.diff(G, x).subs(yp, rhs)) == 0
for wrongq in [(x + 1)*(y - 3)/((x - 4)*(y + 2)), (x - 1)*(y + 3)/((x - 2)*(y + 4))]:
    assert sp.simplify(wrongq - (x*y + 3*x - y - 3)/(x*y - 2*x + 4*y - 8)) != 0
assert sp.simplify(rhs - (x*y + 3*x - y - 3)/(x*y - 2*x + 4*y - 8)) == 0
# 방법 2: 분리한 적분을 sympy 로
print(sp.integrate((Yv - 2)/(Yv + 3), Yv), '|', sp.integrate((X - 1)/(X + 4), X))
print('verify01c OK')
