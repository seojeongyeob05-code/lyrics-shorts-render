# 06강 2회차(해설 재대조) 새 문제 검산: 방법 1 음함수/직접 대입, 방법 2 치환한 선형식을 sympy dsolve
import sympy as sp
x, y, C = sp.symbols('x y C', real=True)
# 190: (x^2 - y) y' + x = 0  ->  x^2 = y - 1/2 + C e^{-2y}
def solves(F):   # F(x,y)=0 이 해인지: y' = -F_x/F_y 를 ODE 에 넣기
    yp = -sp.diff(F, x)/sp.diff(F, y)
    r = (x**2 - y)*yp + x
    if F.has(C):   # F = 0 위에서만 성립하므로 C 를 F = 0 에서 풀어 대입
        r = r.subs(C, sp.solve(F, C)[0])
    return sp.simplify(r) == 0
assert solves(x**2 - (y - sp.Rational(1, 2) + C*sp.exp(-2*y)))
for W in [y**2 - (x - sp.Rational(1, 2) + C*sp.exp(-2*x)), x**2 - (y - sp.Rational(1, 2) + C*sp.exp(2*y)), x - (y - sp.Rational(1, 2) + C*sp.exp(-2*y))]:
    assert not solves(W)
U = sp.Function('U'); print('190 u=x^2:', sp.dsolve(U(y).diff(y) + 2*U(y) - 2*y))
# 186: sqrt(y)(y' + y) = 1, y(0) = 4  ->  y^{3/2} = 1 + 7 e^{-3x/2}
Y = (1 + 7*sp.exp(-sp.Rational(3, 2)*x))**sp.Rational(2, 3)
assert sp.simplify(sp.sqrt(Y)*(Y.diff(x) + Y) - 1) == 0 and sp.simplify(Y.subs(x, 0) - 4) == 0
Y3 = (1 + 3*sp.exp(-sp.Rational(3, 2)*x))**sp.Rational(2, 3)   # u(0)=4 로 넣은 실수
assert sp.simplify(Y3.subs(x, 0) - 4) != 0
u = sp.Function('u'); print('186 u=y^{3/2}:', sp.dsolve(u(x).diff(x) + sp.Rational(3, 2)*u(x) - sp.Rational(3, 2), ics={u(0): 8}))
print('verify06c OK')
